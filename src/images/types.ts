export interface ImageProvider {
    /** gets a picture for a reply, or null if there is none; when it throws, the reply shows a bundled picture */
    find(request: ImageRequest): Promise<FoundImage | null>;
    /** throws if the search term can never work, so that a mistake shows up when the bot starts */
    checkSearchTerm?(searchTerm: string): void;
}

export interface ImageRequest {
    /** from AI_IMAGE_SEARCH or imageSearch, if set */
    searchTerm?: string;
    /** the bot's reply, which the picture goes with */
    reply: string;
    /** aborted when the bot gives up waiting */
    signal: AbortSignal;
}

export interface FoundImage {
    data: Buffer;
    /** with its extension, e.g. `picture.png` */
    filename: string;
    /** page to credit; the reply links to it */
    sourceUrl?: string;
    /** says in the reply that the picture is AI generated */
    aiGenerated?: boolean;
}
