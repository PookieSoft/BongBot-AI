export interface AiModel {
    /** shown in the help command */
    name: string;
    /** turns the persona and the conversation so far into the bot's reply */
    reply(request: ChatRequest): Promise<string>;
}

export interface ChatRequest {
    /** the persona, sent as the system prompt */
    context: string;
    /** earlier messages, oldest first, without the new one */
    history: ChatMessage[];
    message: ChatMessage;
}

export interface ChatMessage {
    role: 'user' | 'assistant';
    /** user messages start with the author's name, e.g. "Nick: hello" */
    content: string;
}
