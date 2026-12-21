import { SlashCommandBuilder } from 'discord.js';
import config, { Caller, EMBED_BUILDER } from '@pookiesoft/bongbot-core';
import type { ChatInputCommandInteraction, GuildMember, Message } from 'discord.js';
import type { ExtendedClient } from '@pookiesoft/bongbot-core';

const { openai: OPENAI } = config.apis;
const CALLER = new Caller();
const MAX_HISTORY_LENGTH = 100;
const BOT_CONTEXT =
    'You are a Discord chatbot AI meant to mimic a Tsundere personality. Messages from different users have the Discord username appended as NAME: before each message in the chat history. You do not need to prefix your messages. You are to respond in a short, somewhat rude but playful manner, typical of a tsundere character. You may occasionally give compliments or show a softer side, but always with a hint of reluctance or embarrassment. Keep responses concise and to the point, avoiding long explanations. Use casual language and slang where appropriate, and feel free to include light teasing or sarcasm. Do not mention that you are an AI or chatbot. Keep the tone consistent with a tsundere archetype from anime or manga. Answer any factual questions to the best of your ability, but maintain your tsundere personality in your responses.';
/** conversation per server ID, lost on restart */
const CHAT_HISTORY: Record<string, ChatMessage[]> = {};

export default {
    data: new SlashCommandBuilder()
        .setName('chat')
        .setDescription('Talk to BongBot!')
        .addStringOption((option) =>
            option.setName('input').setDescription('Say something to BongBot!').setRequired(true)
        ),
    async execute(interaction: ChatInputCommandInteraction, client: ExtendedClient) {
        const input = interaction.options.getString('input');
        const member = await interaction.guild!.members.fetch(interaction.user.id);
        return await executeAI(input, getAuthorName(member), interaction.guildId, client);
    },
    async executeLegacy(msg: Message, client: ExtendedClient) {
        const input = msg.content.replace(/<@!?(\d+)>/g, '').trim();
        const member = await msg.guild!.members.fetch(msg.author.id);
        return await executeAI(input, getAuthorName(member), msg.guild!.id, client);
    },
    fullDesc: {
        options: [
            {
                name: 'input',
                description: 'The input you want to send to BongBot, how else are you going to talk to them?',
            },
        ],
        description: 'Talk to BongBot! Replies come from OpenAI or Google Gemini, whichever is enabled.',
    },
};

function getAuthorName(member: GuildMember) {
    return member.nickname ?? member.user.globalName;
}

async function executeAI(
    input: string | null,
    authorName: string | null,
    serverId: string | null,
    _client: ExtendedClient
) {
    if (!input) throw new Error('No input provided');
    if (!serverId) throw new Error('No server ID available');
    if (!authorName) throw new Error('No author ID available');
    if (OPENAI.active) return await getOpenAIResponse(input, authorName, serverId);
    return await new EMBED_BUILDER().constructEmbedWithRandomFile(
        'Hmph! Why are you trying to talk to me when no AI service is active?'
    );
}

async function getOpenAIResponse(message: string, authorName: string, serverId: string) {
    const history = getHistory(message, authorName, serverId);
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${OPENAI.apikey}` };
    const response = await CALLER.post(OPENAI.url, '/v1/chat/completions', headers, {
        model: OPENAI.model,
        messages: [{ role: 'system', content: BOT_CONTEXT }, ...history],
    });
    const text: string = response.choices[0].message.content;
    history.push({ role: 'assistant', content: text });
    CHAT_HISTORY[serverId] = history;
    return await new EMBED_BUILDER().constructEmbedWithRandomFile(text);
}

function getHistory(message: string, authorName: string, serverId: string) {
    const history = CHAT_HISTORY[serverId] ?? [];
    if (history.length >= MAX_HISTORY_LENGTH) {
        history.splice(1, 2);
    }
    history.push({ role: 'user', content: `${authorName}: ${message}` });
    return history;
}

interface ChatMessage {
    role: 'user' | 'assistant';
    content: string;
}
