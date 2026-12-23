import { basicStart, buildUnknownError } from '@pookiesoft/bongbot-core';
import type { Message, MessageReplyOptions } from 'discord.js';
import buildCommands from './commands/build_commands.js';

const bot = await basicStart('PookieSoft', 'BongBot-AI', buildCommands);

/** an error left uncaught here would end the process */
bot.on('messageCreate', (message: Message) => respondToMention(message).catch(logError));

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, stop);

async function stop() {
    await bot.destroy().catch(logError);
    bot.commands.get('chat')!.close();
    process.exit(0);
}

async function respondToMention(message: Message) {
    if (message.author.bot || !message.mentions.users.has(bot.user!.id)) return;
    const content = message.content.replace(new RegExp(`<@!?${bot.user!.id}>`, 'g'), '').trim();
    if (!content) {
        await message.reply('You need to say something when you mention me.');
        return;
    }
    let thinking: Message | undefined;
    let response: MessageReplyOptions;
    try {
        thinking = await message.reply({ content: 'BongBot is thinking...', allowedMentions: { repliedUser: false } });
        response = await bot.commands.get('chat')!.executeLegacy(message, bot);
    } catch (error) {
        response = (await buildUnknownError(error)) as MessageReplyOptions;
    }
    try {
        await thinking?.delete();
    } catch (error) {
        logError(error as Error);
    }
    await message.reply(response);
}

function logError(error: Error) {
    bot.logger.error(error);
}
