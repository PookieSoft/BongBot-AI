import { GoogleGenAI } from '@google/genai';
import { readConfig } from '../config.js';
import type { ImageProvider } from './types.js';

const DEFAULT_DESCRIPTION =
    "80's art style, retro art style, young woman, silver hair, medium length hair, fair skin,wearing a vibrant holographic-style pull over hoodie with geometric patterns and pixel art elements and a white base colour, denim shorts, cat ears instead of human ears, aqua blue eyes. Capture her in a dynamic pose, interacting with her cyberspace surroundings or looking at the viewer. She has her characteristic Tsundere expression. Anime style, retro 80s, neon lighting, glowing accents, soft focus, slight VHS distortion, vibrant purples and blues, Cyberspace locale, vibrant colors, cinematic. high detail, dynamic composition, cinematic lighting, 2k resolution, face focus. Style inspiration: Akira, Sailor Moon, Cowboy Bebop, Ranma 1/2.";
const IMAGE_INSTRUCTIONS =
    'If you previously generated an image, generate a new one with a different pose. The image should be square, 1:1 aspect ratio.';

export const geminiImages = createGeminiImages();

/** draws a new picture for each reply; ignores the search term */
export function createGeminiImages({
    apiKey,
    description = DEFAULT_DESCRIPTION,
    model,
}: GeminiImagesOptions = {}): ImageProvider {
    return {
        async find({ reply, signal }) {
            const { googleai } = readConfig();
            const key = apiKey ?? googleai.apiKey;
            if (!key) throw new Error('Google API key not set');
            const response = await new GoogleGenAI({ apiKey: key }).models.generateContent({
                model: model ?? googleai.imageModel,
                contents: `${description} ${IMAGE_INSTRUCTIONS} The image should reflect an expression accompanying the following text response: ${reply} Do not add the text in the image.`,
                config: { abortSignal: signal },
            });
            const image = response.candidates?.[0].content?.parts?.find((part) => part.inlineData)?.inlineData;
            if (!image?.data) {
                throw new Error(`Image generation failed, no image returned. Response: ${JSON.stringify(response)}`);
            }
            const extension = image.mimeType!.replace('image/', '');
            return { data: Buffer.from(image.data, 'base64'), filename: `picture.${extension}`, aiGenerated: true };
        },
    };
}

export interface GeminiImagesOptions {
    /** defaults to GOOGLEAI_API_KEY; image models need a paid key */
    apiKey?: string;
    /** the character and art style to draw; defaults to a retro anime tsundere */
    description?: string;
    /** defaults to GOOGLEAI_IMAGE_MODEL */
    model?: string;
}
