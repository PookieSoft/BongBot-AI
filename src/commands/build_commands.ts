import { commandBuilder } from '@pookiesoft/bongbot-core';
import type { ExtendedClient } from '@pookiesoft/bongbot-core';
import chatbot from './chat_ai.js';

export default function buildCommands(client: ExtendedClient) {
    return commandBuilder(client, [chatbot]);
}
