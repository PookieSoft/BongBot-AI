import { AttachmentBuilder, InteractionContextType, SlashCommandBuilder, cleanContent } from 'discord.js';
import { EMBED_BUILDER, LOGGER } from '@pookiesoft/bongbot-core';
import type {
    ChatInputCommandInteraction,
    Client,
    Guild,
    GuildMember,
    GuildTextBasedChannel,
    Message,
    TextBasedChannel,
} from 'discord.js';
import { readConfig } from '../config.js';
import { Cooldown } from '../helpers/cooldown.js';
import { MemoryChatHistoryStore } from '../history/memory_chat_history_store.js';
import type { ChatHistoryStore } from '../history/types.js';
import { createBooru } from '../images/booru.js';
import type { FoundImage, ImageProvider } from '../images/types.js';
import { checkTimeout, getFailureReply, withTimeout } from '../models/model_failure.js';
import type { AiModel, ChatMessage } from '../models/types.js';

const COOLDOWN_REPLY = 'Hmph, give me a second!';
const HEADING = '### ';
/** Discord allows 4,096 characters in an embed description */
const MAX_REPLY_LENGTH = 4_096 - HEADING.length;
const MAX_USER_LOOKUPS = 10;
/** Discord's upload limit in a server without boosts */
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const FOOTER_TEXT = 'Text is AI generated. feedback: https://forms.gle/dYBxiw315h47NpNf7';
const BOT_CONTEXT =
    'You are a Discord chatbot AI meant to mimic a Tsundere personality. Messages from different users have the Discord username appended as NAME: before each message in the chat history. You do not need to prefix your messages. You are to respond in a short, somewhat rude but playful manner, typical of a tsundere character. You may occasionally give compliments or show a softer side, but always with a hint of reluctance or embarrassment. Keep responses concise and to the point, avoiding long explanations. Use casual language and slang where appropriate, and feel free to include light teasing or sarcasm. Do not mention that you are an AI or chatbot. Keep the tone consistent with a tsundere archetype from anime or manga. Answer any factual questions to the best of your ability, but maintain your tsundere personality in your responses.';

export default {
    getData(model: AiModel, options?: ChatCommandOptions) {
        return new ChatCommand(model, options);
    },
};

export class ChatCommand {
    readonly data = new SlashCommandBuilder()
        .setName('chat')
        .setDescription('Talk to BongBot!')
        .setContexts(InteractionContextType.Guild)
        .addStringOption((option) =>
            option.setName('input').setDescription('Say something to BongBot!').setRequired(true)
        );
    readonly fullDesc: { options: { name: string; description: string }[]; description: string };
    private readonly model: AiModel;
    private readonly history: ChatHistoryStore;
    private readonly findImage?: () => Promise<FoundImage>;
    private readonly cooldown: Cooldown;
    private readonly timeoutSeconds: number;

    constructor(
        model: AiModel,
        {
            history = new MemoryChatHistoryStore(),
            imageSearch = readConfig().imageSearch,
            imageProvider,
            cooldownSeconds = readConfig().cooldownSeconds,
            timeoutSeconds = readConfig().timeoutSeconds,
        }: ChatCommandOptions = {}
    ) {
        this.model = model;
        this.history = history;
        this.findImage = createImageSearch(imageSearch, imageProvider);
        this.cooldown = new Cooldown(cooldownSeconds);
        this.timeoutSeconds = checkTimeout(timeoutSeconds);
        this.fullDesc = {
            options: [
                {
                    name: 'input',
                    description: 'The input you want to send to BongBot, how else are you going to talk to them?',
                },
            ],
            description: `Talk to BongBot! Replies come from ${model.name}.`,
        };
    }

    toJSON() {
        return this.data.toJSON();
    }

    async execute(interaction: ChatInputCommandInteraction, client: ChatClient) {
        const member = await fetchMember(interaction.guild, interaction.user.id);
        const input = await nameMentions(interaction.options.getString('input') ?? '', interaction.channel);
        return await this.chat(input, interaction.user.id, member, interaction.channelId, client);
    }

    async executeLegacy(msg: Message, client: ChatClient) {
        const member = await fetchMember(msg.guild, msg.author.id);
        const withoutBot = msg.content.replace(new RegExp(`<@!?${client.user!.id}>`, 'g'), '');
        const input = (await nameMentions(withoutBot, msg.channel)).trim();
        return await this.chat(input, msg.author.id, member, msg.channelId, client);
    }

    private async chat(input: string, userId: string, member: GuildMember, channelId: string, client: ChatClient) {
        if (!input) throw new Error('No input provided');
        if (!this.cooldown.tryStart(userId)) {
            return await new EMBED_BUILDER().constructEmbedWithRandomFile(COOLDOWN_REPLY);
        }
        const message: ChatMessage = { role: 'user', content: `${member.displayName}: ${input}` };
        const history = await this.history.get(channelId);
        let text: string;
        try {
            const reply = await withTimeout(
                (signal) => this.model.reply({ context: BOT_CONTEXT, history, message, signal }),
                this.timeoutSeconds
            );
            text = shorten(reply);
        } catch (error) {
            LOGGER.default.error(error as Error);
            return await new EMBED_BUILDER().constructEmbedWithRandomFile(getFailureReply(error));
        }
        await this.history.save(channelId, message, { role: 'assistant', content: text });
        return await this.buildReply(text, client);
    }

    private async buildReply(text: string, client: ChatClient) {
        if (!this.findImage) return await new EMBED_BUILDER().constructEmbedWithRandomFile(text);
        try {
            const { data, filename, source } = await withTimeout(this.findImage, this.timeoutSeconds);
            const builder = new EMBED_BUILDER(new AttachmentBuilder(data, { name: filename }))
                .constructEmbedWithAttachment(`${HEADING}${text}`, filename)
                .addFooter(FOOTER_TEXT, client.user!.displayAvatarURL());
            builder.embed.setAuthor({ name: `Picture from ${source.name}`, url: source.url });
            return builder.build();
        } catch (error) {
            LOGGER.default.error(error as Error);
            return await new EMBED_BUILDER().constructEmbedWithRandomFile(text);
        }
    }
}

function createImageSearch(searchTerm?: string, imageProvider?: ImageProvider) {
    if (!searchTerm) {
        console.warn('AI_IMAGE_SEARCH (or imageSearch) is not set, so chat replies will show bundled pictures.');
        return;
    }
    const provider = imageProvider ?? createBooru();
    provider.checkSearchTerm?.(searchTerm);
    return async () => {
        const image = await provider.find(searchTerm);
        if (!image) throw new Error(`No picture found for "${searchTerm}"`);
        if (image.data.length > MAX_IMAGE_BYTES) throw new Error('The picture is too large for Discord');
        return image;
    };
}

/** replaces mention codes such as `<@123>` with names such as `@Bob` */
async function nameMentions(text: string, channel: TextBasedChannel | null) {
    if (!channel) return text;
    const userIds = new Set(Array.from(text.matchAll(/<@!?(\d+)>/g), ([, id]) => id));
    // cleanContent only knows users that discord.js has already cached
    await Promise.allSettled(
        [...userIds].slice(0, MAX_USER_LOOKUPS).map((id) => lookUpUser(id, channel as GuildTextBasedChannel))
    );
    return cleanContent(text, channel);
}

async function lookUpUser(id: string, { guild, client }: GuildTextBasedChannel) {
    await guild.members.fetch(id).catch(() => client.users.fetch(id));
}

async function fetchMember(guild: Guild | null, userId: string) {
    if (!guild) throw new Error('Chat only works in servers that the bot has joined');
    return await guild.members.fetch(userId);
}

function shorten(reply: string) {
    if (reply.length <= MAX_REPLY_LENGTH) return reply;
    const withoutHalfEmoji = reply.slice(0, MAX_REPLY_LENGTH - 1).replace(/[\uD800-\uDBFF]$/, '');
    return `${withoutHalfEmoji}…`;
}

/** any discord.js client will do */
type ChatClient = Pick<Client, 'user'>;

export interface ChatCommandOptions {
    /** defaults to a new in-memory store, so each command has its own conversations */
    history?: ChatHistoryStore;
    /** what to search for pictures of; defaults to AI_IMAGE_SEARCH; without it, replies show a bundled picture */
    imageSearch?: string;
    /** where to find pictures; defaults to Safebooru, or the booru in IMAGE_PROVIDER */
    imageProvider?: ImageProvider;
    /** how long each user waits between messages; defaults to AI_COOLDOWN_SECONDS, then 10; 0 turns it off */
    cooldownSeconds?: number;
    /** how long to wait for the model; defaults to AI_TIMEOUT_SECONDS, then 30; at most 900 */
    timeoutSeconds?: number;
}
