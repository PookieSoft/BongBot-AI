import { GoogleGenerativeAI } from '@google/generative-ai';
import { AttachmentBuilder, SlashCommandBuilder } from 'discord.js';
import config, { Caller, EMBED_BUILDER, LOGGER } from '@pookiesoft/bongbot-core';
import type { ChatInputCommandInteraction, GuildMember, Message } from 'discord.js';
import type { ExtendedClient } from '@pookiesoft/bongbot-core';

const { openai: OPENAI, googleai: GOOGLEAI } = config.apis;
const CALLER = new Caller();
const MAX_HISTORY_LENGTH = 100;
const MAX_OUTPUT_TOKENS = 2000;
const IMAGE_NAME = 'tsundere.png';
const FOOTER_TEXT = 'Images and text are AI generated. feedback: https://forms.gle/dYBxiw315h47NpNf7';
const BOT_CONTEXT =
    'You are a Discord chatbot AI meant to mimic a Tsundere personality. Messages from different users have the Discord username appended as NAME: before each message in the chat history. You do not need to prefix your messages. You are to respond in a short, somewhat rude but playful manner, typical of a tsundere character. You may occasionally give compliments or show a softer side, but always with a hint of reluctance or embarrassment. Keep responses concise and to the point, avoiding long explanations. Use casual language and slang where appropriate, and feel free to include light teasing or sarcasm. Do not mention that you are an AI or chatbot. Keep the tone consistent with a tsundere archetype from anime or manga. Answer any factual questions to the best of your ability, but maintain your tsundere personality in your responses.';
const IMAGE_DESCRIPTION =
    "80's art style, retro art style, young woman, silver hair, medium length hair, fair skin,wearing a vibrant holographic-style pull over hoodie with geometric patterns and pixel art elements and a white base colour, denim shorts, cat ears instead of human ears, aqua blue eyes. Capture her in a dynamic pose, interacting with her cyberspace surroundings or looking at the viewer. She has her characteristic Tsundere expression. Anime style, retro 80s, neon lighting, glowing accents, soft focus, slight VHS distortion, vibrant purples and blues, Cyberspace locale, vibrant colors, cinematic. high detail, dynamic composition, cinematic lighting, 2k resolution, face focus. Style inspiration: Akira, Sailor Moon, Cowboy Bebop, Ranma 1/2. If you previously generated an image, generate a new one with a different pose. The image should be square, 1:1 aspect ratio.";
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
    client: ExtendedClient
) {
    if (!input) throw new Error('No input provided');
    if (!serverId) throw new Error('No server ID available');
    if (!authorName) throw new Error('No author ID available');
    if (OPENAI.active) return await getOpenAIResponse(input, authorName, serverId);
    if (GOOGLEAI.active) return await getGeminiResponse(input, authorName, serverId, client);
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

async function getGeminiResponse(message: string, authorName: string, serverId: string, client: ExtendedClient) {
    if (!GOOGLEAI.apikey) throw new Error('Google API key not set');
    const genAI = new GoogleGenerativeAI(GOOGLEAI.apikey);
    const textModel = genAI.getGenerativeModel({ model: GOOGLEAI.model, systemInstruction: BOT_CONTEXT });
    const history = getHistory(message, authorName, serverId);
    const chat = textModel.startChat({
        history: history.slice(0, -1).map(({ role, content }) => ({
            role: role === 'assistant' ? 'model' : 'user',
            parts: [{ text: content }],
        })),
        generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS },
    });
    const text = (await chat.sendMessage(history.at(-1)!.content)).response.text();
    if (!text) throw new Error('No response from AI - potentially malicious prompt?');
    history.push({ role: 'assistant', content: text });
    CHAT_HISTORY[serverId] = history;

    try {
        return new EMBED_BUILDER(await generateImage(genAI, text))
            .constructEmbedWithAttachment(`### ${text}`, IMAGE_NAME)
            .addFooter(FOOTER_TEXT, client.user!.displayAvatarURL())
            .build();
    } catch (error) {
        LOGGER.default.error(error as Error);
        return await new EMBED_BUILDER().constructEmbedWithRandomFile(text);
    }
}

async function generateImage(genAI: GoogleGenerativeAI, text: string) {
    const imageModel = genAI.getGenerativeModel({ model: GOOGLEAI.image_model });
    const prompt = `${IMAGE_DESCRIPTION} The image should reflect an expression accompanying the following text response: ${text} Do not add the text in the image.`;
    const { response } = await imageModel.generateContent(prompt);
    const image = response.candidates![0].content.parts.find((part) => part.inlineData)?.inlineData;
    if (!image) throw new Error(`Image generation failed, no image returned. Response: ${JSON.stringify(response)}`);
    return new AttachmentBuilder(Buffer.from(image.data, 'base64'), { name: IMAGE_NAME });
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
