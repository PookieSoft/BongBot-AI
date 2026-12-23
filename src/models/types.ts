export interface AiModel {
    /** shown in the help command */
    name: string;
    /**
     * turns the persona and the conversation so far into the bot's reply;
     * throws on failure, ideally an error with the HTTP `status`
     */
    reply(request: ChatRequest): Promise<string | ModelReply>;
}

export interface ChatRequest {
    /** the persona, sent as the system prompt */
    context: string;
    /** earlier messages, oldest first, without the new one */
    history: ChatMessage[];
    message: ChatMessage;
    /** aborted when the bot gives up waiting; pass it to `fetch` or your SDK to cancel the request */
    signal?: AbortSignal;
}

export interface ChatMessage {
    role: 'user' | 'assistant';
    /** user messages start with the author's name, e.g. "Nick: hello" */
    content: string;
}

export interface ModelReply {
    text: string;
    /** for the log, e.g. `gemini-3.1-flash-lite`; defaults to the model's `name` */
    model?: string;
    /** used by the whole request, for the log */
    tokens?: number;
}
