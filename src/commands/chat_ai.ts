import { existsSync } from 'node:fs';
import path from 'node:path';
import { AttachmentBuilder, InteractionContextType, SlashCommandBuilder, cleanContent } from 'discord.js';
import { EMBED_BUILDER, LOGGER, onShutdown } from '@pookiesoft/bongbot-core';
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
import { SqliteChatHistoryStore } from '../history/sqlite_chat_history_store.js';
import type { ChatHistoryStore } from '../history/types.js';
import { createBooru } from '../images/booru.js';
import { geminiImages } from '../images/gemini_images.js';
import type { ImageProvider } from '../images/types.js';
import { checkTimeout, getFailureReply, withTimeout } from '../models/model_failure.js';
import type { AiModel, ChatMessage, ModelReply } from '../models/types.js';

const COOLDOWN_REPLY = 'Hmph, give me a second!';
const HEADING = '### ';
/** Discord allows 4,096 characters in an embed description */
const MAX_REPLY_LENGTH = 4_096 - HEADING.length;
const MAX_USER_LOOKUPS = 10;
/** Discord's upload limit in a server without boosts */
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const FEEDBACK_TEXT = 'feedback: https://forms.gle/dYBxiw315h47NpNf7';
const HISTORY_NOTE =
    'So that BongBot can follow the conversation, messages to it and its replies are kept until about an hour after the last one.';
const DEFAULT_CONTEXT =
    'You are a Discord chatbot AI meant to mimic a Tsundere personality. You are to respond in a short, somewhat rude but playful manner, typical of a tsundere character. You may occasionally give compliments or show a softer side, but always with a hint of reluctance or embarrassment. Keep responses concise and to the point, avoiding long explanations. Use casual language and slang where appropriate, and feel free to include light teasing or sarcasm. Do not mention that you are an AI or chatbot. Keep the tone consistent with a tsundere archetype from anime or manga. Answer any factual questions to the best of your ability, but maintain your tsundere personality in your responses.';
/** sent after every persona */
const NAME_INSTRUCTIONS =
    'Each user message starts with its author\'s name, for example "Nick: hello". Do not start your replies with a name.';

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
    private readonly context: string;
    private readonly history: ChatHistoryStore;
    private readonly imageSearch?: string;
    private readonly imageProvider?: ImageProvider;
    private readonly cooldown: Cooldown;
    private readonly timeoutSeconds: number;

    constructor(
        model: AiModel,
        {
            context = DEFAULT_CONTEXT,
            history,
            imageSearch = readConfig().imageSearch,
            imageProvider = selectImageProvider(imageSearch),
            cooldownSeconds = readConfig().cooldownSeconds,
            timeoutSeconds = readConfig().timeoutSeconds,
        }: ChatCommandOptions = {}
    ) {
        this.model = model;
        this.context = `${context}\n\n${NAME_INSTRUCTIONS}`;
        if (imageSearch) imageProvider?.checkSearchTerm?.(imageSearch);
        this.imageSearch = imageSearch;
        this.imageProvider = imageProvider;
        this.cooldown = new Cooldown(cooldownSeconds);
        this.timeoutSeconds = checkTimeout(timeoutSeconds);
        this.history = history ?? createHistory();
        onShutdown('the chat history', () => this.close());
        this.fullDesc = {
            options: [
                {
                    name: 'input',
                    description: 'The input you want to send to BongBot, how else are you going to talk to them?',
                },
            ],
            description: `Talk to BongBot! Replies come from ${model.name}.${history ? '' : ` ${HISTORY_NOTE}`}`,
        };
    }

    toJSON() {
        return this.data.toJSON();
    }

    /** closes the chat history; runs by itself on SIGINT or SIGTERM */
    close() {
        this.history.close?.();
    }

    async execute(interaction: ChatInputCommandInteraction, client: ChatClient) {
        const member = await fetchMember(interaction.guild, interaction.user.id);
        const input = await nameMentions(interaction.options.getString('input') ?? '', interaction.channel);
        return await this.chat(input, interaction.user.id, member, interaction.channelId, client, interaction.id);
    }

    async executeLegacy(msg: Message, client: ChatClient) {
        const member = await fetchMember(msg.guild, msg.author.id);
        const withoutBot = msg.content.replace(new RegExp(`<@!?${client.user!.id}>`, 'g'), '');
        const input = (await nameMentions(withoutBot, msg.channel)).trim();
        return await this.chat(input, msg.author.id, member, msg.channelId, client, msg.id);
    }

    private async chat(
        input: string,
        userId: string,
        member: GuildMember,
        channelId: string,
        client: ChatClient,
        requestId: string
    ) {
        if (!input) throw new Error('No input provided');
        if (!this.cooldown.tryStart(userId)) {
            return await new EMBED_BUILDER().constructEmbedWithRandomFile(COOLDOWN_REPLY);
        }
        const message: ChatMessage = { role: 'user', content: `${member.displayName}: ${input}` };
        const history = await this.history.get(channelId);
        const startedAt = Date.now();
        let text: string;
        try {
            const reply = await withTimeout(
                (signal) => this.model.reply({ context: this.context, history, message, signal }),
                this.timeoutSeconds
            );
            const details: ModelReply = typeof reply === 'string' ? { text: reply } : reply;
            text = shorten(details.text);
            const { model = this.model.name, tokens } = details;
            const usage = tokens === undefined ? '' : ` (${tokens} tokens)`;
            const summary = `Chat reply from ${model} in ${Date.now() - startedAt} ms${usage}`;
            LOGGER.default.info(summary, undefined, toLogSource(requestId));
        } catch (error) {
            LOGGER.default.error(error as Error, toLogSource(requestId));
            return await new EMBED_BUILDER().constructEmbedWithRandomFile(getFailureReply(error));
        }
        try {
            await this.history.save(channelId, message, { role: 'assistant', content: text });
        } catch (error) {
            LOGGER.default.error(error as Error, toLogSource(requestId));
        }
        return await this.buildReply(text, client, requestId);
    }

    private async buildReply(text: string, client: ChatClient, requestId: string) {
        const { imageProvider, imageSearch: searchTerm } = this;
        if (!imageProvider) return await new EMBED_BUILDER().constructEmbedWithRandomFile(text);
        try {
            const image = await withTimeout(
                (signal) => imageProvider.find({ searchTerm, reply: text, signal }),
                this.timeoutSeconds
            );
            if (!image) throw new Error(`No picture found (search term: ${searchTerm ?? 'none'})`);
            const { data, filename, sourceUrl, aiGenerated } = image;
            if (data.length > MAX_IMAGE_BYTES) throw new Error('The picture is too large for Discord');
            const credit = sourceUrl ? `\nsource: ${sourceUrl}` : '';
            return new EMBED_BUILDER(new AttachmentBuilder(data, { name: filename }))
                .constructEmbedWithAttachment(`${HEADING}${text}`, filename)
                .addFooter(
                    `${aiGenerated ? 'Images and text are' : 'Text is'} AI generated. ${FEEDBACK_TEXT}${credit}`,
                    client.user!.displayAvatarURL()
                )
                .build();
        } catch (error) {
            LOGGER.default.error(error as Error, toLogSource(requestId));
            return await new EMBED_BUILDER().constructEmbedWithRandomFile(text);
        }
    }
}

/** loggers save the ID as `correlation_id`; a mention has no interaction, so it uses the message's */
function toLogSource(id: string) {
    return { id } as ChatInputCommandInteraction;
}

function createHistory(): ChatHistoryStore {
    const { databasePath } = readConfig();
    if (existsSync(path.dirname(databasePath))) return new SqliteChatHistoryStore(databasePath);
    console.warn(
        `The folder of "${databasePath}" (AI_DATABASE_PATH) does not exist, so chat history is kept in memory and lost on restart.`
    );
    return new MemoryChatHistoryStore();
}

function selectImageProvider(searchTerm?: string): ImageProvider | undefined {
    const { imageProvider } = readConfig();
    if (imageProvider === 'gemini') return geminiImages;
    if (imageProvider !== 'booru') {
        throw new Error(`AI_IMAGE_PROVIDER must be booru or gemini, but is "${imageProvider}"`);
    }
    if (searchTerm) return createBooru();
    console.warn('AI_IMAGE_SEARCH (or imageSearch) is not set, so chat replies will show bundled pictures.');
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
    /** the bot's persona, as instructions to the model; defaults to a tsundere */
    context?: string;
    /** defaults to a SQLite database at AI_DATABASE_PATH, then ./data/ai.db; kept in memory if that folder does not exist */
    history?: ChatHistoryStore;
    /** what to search for pictures of; defaults to AI_IMAGE_SEARCH */
    imageSearch?: string;
    /**
     * where pictures come from; defaults to AI_IMAGE_PROVIDER, then a booru search;
     * without a search term, the booru is not used and replies show a bundled picture
     */
    imageProvider?: ImageProvider;
    /** how long each user waits between messages; defaults to AI_COOLDOWN_SECONDS, then 10; 0 turns it off */
    cooldownSeconds?: number;
    /** how long to wait for the model; defaults to AI_TIMEOUT_SECONDS, then 30; at most 900 */
    timeoutSeconds?: number;
}
