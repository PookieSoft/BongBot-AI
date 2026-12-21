import { basicStart, buildUnknownError } from '@pookiesoft/bongbot-core';
import type { Message, MessageReplyOptions } from 'discord.js';
import buildCommands from './commands/build_commands.js';

const bot = await basicStart('PookieSoft', 'BongBot-AI', buildCommands);

/** respond to messages mentioning the bot */
bot.on('messageCreate', async (message: Message) => {
    if (message.author.bot || !message.mentions.users.has(bot.user!.id)) return;
    const content = message.content.replace(new RegExp(`<@!?${bot.user!.id}>`, 'g'), '').trim();
    if (!content) return await message.reply('You need to say something when you mention me.');
    let thinking: Message | undefined;
    let response: MessageReplyOptions;
    try {
        thinking = await message.reply({ content: 'BongBot is thinking...', allowedMentions: { repliedUser: false } });
        response = await bot.commands.get('chat')!.executeLegacy(message, bot);
    } catch (error) {
        response = (await buildUnknownError(error)) as MessageReplyOptions;
    }
    await thinking?.delete();
    await message.reply(response);
});
