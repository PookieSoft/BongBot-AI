import { describe, it, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { createBooru } from '../../src/images/booru.js';
import { server } from '../mocks/server.js';

const SAFEBOORU_URL = 'https://safebooru.org/index.php';
const GELBOORU_URL = 'https://gelbooru.com/index.php';

describe('createBooru', () => {
    it('finds a Safebooru picture for the search term, without AI images', async () => {
        const searches = mockSearch(SAFEBOORU_URL, [createPost('safebooru.org')]);
        mockPicture('https://safebooru.org/images/1.png');

        const image = await createBooru({}).find(createRequest('smug cat_ears'));

        expect(searches).toEqual(['smug cat_ears -ai-generated']);
        expect(image!.data.toString()).toBe('picture');
        expect(image!.filename).toBe('safebooru-image.png');
        expect(image!.source).toEqual({
            name: 'Safebooru',
            url: 'https://safebooru.org/index.php?page=post&s=view&id=1',
        });
    });

    it('returns nothing when no picture matches', async () => {
        mockSearch(SAFEBOORU_URL, []);
        expect(await createBooru({}).find(createRequest('tsundere'))).toBeNull();
    });

    it('throws when the search fails', async () => {
        server.use(http.get(SAFEBOORU_URL, () => new HttpResponse('down', { status: 503 })));
        await expect(createBooru({}).find(createRequest('tsundere'))).rejects.toThrow('Safebooru is unavailable');
    });

    it('throws when the picture cannot be downloaded', async () => {
        mockSearch(SAFEBOORU_URL, [createPost('safebooru.org')]);
        server.use(http.get('https://safebooru.org/images/1.png', () => new HttpResponse('gone', { status: 404 })));
        await expect(createBooru({}).find(createRequest('tsundere'))).rejects.toThrow('could not deliver the image');
    });

    it('tries again after a network failure', async () => {
        server.use(http.get(SAFEBOORU_URL, () => HttpResponse.json([])));
        server.use(http.get(SAFEBOORU_URL, () => HttpResponse.error(), { once: true }));
        expect(await createBooru({}).find(createRequest('tsundere'))).toBeNull();
    });

    it("uses Booru's own settings", async () => {
        const searches = mockSearch(GELBOORU_URL, { post: [createPost('gelbooru.com')] });
        mockPicture('https://gelbooru.com/images/1.png');
        const image = await createBooru({ IMAGE_PROVIDER: 'gelbooru', ALLOW_AI_IMAGES: 'true' }).find(
            createRequest('tsundere')
        );
        expect(searches).toEqual(['tsundere rating:general']);
        expect(image!.source!.name).toBe('Gelbooru');
    });

    it('stays safe for work when the bot allows explicit pictures elsewhere', async () => {
        const searches = mockSearch(GELBOORU_URL, { post: [createPost('gelbooru.com', 'explicit')] });
        const env = { IMAGE_PROVIDER: 'gelbooru', GELBOORU_SFW: 'false' };
        expect(await createBooru(env).find(createRequest('tsundere'))).toBeNull();
        expect(searches).toEqual(['tsundere -ai-generated rating:general']);
    });

    it('refuses an unknown image provider straight away', () => {
        expect(() => createBooru({ IMAGE_PROVIDER: 'nonsense' })).toThrow(
            'IMAGE_PROVIDER must be safebooru or gelbooru'
        );
    });

    it.each(['tsundere', 'smug  cat_ears', '-hat', 'saber_(fate)', 'cat*', 'a'.repeat(500)])(
        'accepts the search term "%s"',
        (searchTerm) => {
            expect(() => createBooru({}).checkSearchTerm!(searchTerm)).not.toThrow();
        }
    );

    it.each(['rating:explicit', 'cat, dog', '猫', '   ', 'a'.repeat(501)])(
        'refuses the search term "%s"',
        (searchTerm) => {
            expect(() => createBooru({}).checkSearchTerm!(searchTerm)).toThrow(
                `The image search term (AI_IMAGE_SEARCH or imageSearch) must be booru tags separated by spaces, e.g. "smug cat_ears", and at most 500 characters, but is "${searchTerm}"`
            );
        }
    );
});

function createRequest(searchTerm: string) {
    return { searchTerm, reply: 'baka!', signal: new AbortController().signal };
}

function createPost(host: string, rating = 'general') {
    return { id: 1, rating, file_url: `https://${host}/images/1.png` };
}

function mockSearch(url: string, response: object) {
    const searches: (string | null)[] = [];
    server.use(
        http.get(url, ({ request }) => {
            searches.push(new URL(request.url).searchParams.get('tags'));
            return HttpResponse.json(response);
        })
    );
    return searches;
}

function mockPicture(url: string) {
    server.use(http.get(url, () => new HttpResponse('picture', { headers: { 'content-type': 'image/png' } })));
}
