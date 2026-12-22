import { commandBuilder } from '@pookiesoft/bongbot-core';
import type { ExtendedClient } from '@pookiesoft/bongbot-core';
import { selectModel } from '../models/select_model.js';
import chatbot from './chat_ai.js';

export default function buildCommands(client: ExtendedClient) {
    const { model, generateImage } = selectModel();
    return commandBuilder(client, [chatbot.getData(model, { generateImage })]);
}
