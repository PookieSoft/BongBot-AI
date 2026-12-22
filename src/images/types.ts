export interface ImageProvider {
    /** finds a picture for a reply, or null if there is none; when it throws, the reply shows a bundled picture */
    find(searchTerm: string): Promise<FoundImage | null>;
    /** throws if the search term can never work, so that a mistake shows up when the bot starts */
    checkSearchTerm?(searchTerm: string): void;
}

export interface FoundImage {
    data: Buffer;
    /** with its extension, e.g. `picture.png` */
    filename: string;
    /** credited in the reply */
    source: { name: string; url: string };
}
