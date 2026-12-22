import { HttpImageDownloader, RetryingCaller, createProvider } from '@pookiesoft/bongbot-booru';
import { Caller } from '@pookiesoft/bongbot-core';
import type { ImageProvider } from './types.js';

const MAX_SEARCH_LENGTH = 500;
const TAG = /^-?[a-z0-9_().*-]+$/i;

/** searches the booru chosen by BongBot-Booru's settings, but never for explicit pictures */
export function createBooru(env: NodeJS.ProcessEnv = process.env): ImageProvider {
    const caller = new RetryingCaller(new Caller());
    const booru = createProvider(caller, { ...env, GELBOORU_SFW: 'true' });
    const downloader = new HttpImageDownloader(caller);
    return {
        async find({ searchTerm }) {
            const post = await booru.search(searchTerm!);
            if (!post) return null;
            const { data, filename } = await downloader.download(post.imageUrl, booru.site);
            return { data, filename, source: { name: booru.site.name, url: post.postUrl } };
        },
        checkSearchTerm(searchTerm) {
            const tags = searchTerm.trim().split(/\s+/);
            if (searchTerm.length <= MAX_SEARCH_LENGTH && tags.every((tag) => TAG.test(tag))) return;
            throw new Error(
                `The image search term (AI_IMAGE_SEARCH or imageSearch) must be booru tags separated by spaces, e.g. "smug cat_ears", and at most ${MAX_SEARCH_LENGTH} characters, but is "${searchTerm}"`
            );
        },
    };
}
