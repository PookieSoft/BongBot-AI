import { SlashCommandBuilder } from 'discord.js';
import { EMBED_BUILDER } from '@pookiesoft/bongbot-core';
import type { ChatInputCommandInteraction, GuildMember, Message } from 'discord.js';
import type { ExtendedClient } from '@pookiesoft/bongbot-core';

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
    return await new EMBED_BUILDER().constructEmbedWithRandomFile(
        'Hmph! Why are you trying to talk to me when no AI service is active?'
    );
}
