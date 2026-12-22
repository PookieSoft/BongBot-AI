import { GoogleGenerativeAI } from '@google/generative-ai';
import config from '@pookiesoft/bongbot-core';

const IMAGE_DESCRIPTION =
    "80's art style, retro art style, young woman, silver hair, medium length hair, fair skin,wearing a vibrant holographic-style pull over hoodie with geometric patterns and pixel art elements and a white base colour, denim shorts, cat ears instead of human ears, aqua blue eyes. Capture her in a dynamic pose, interacting with her cyberspace surroundings or looking at the viewer. She has her characteristic Tsundere expression. Anime style, retro 80s, neon lighting, glowing accents, soft focus, slight VHS distortion, vibrant purples and blues, Cyberspace locale, vibrant colors, cinematic. high detail, dynamic composition, cinematic lighting, 2k resolution, face focus. Style inspiration: Akira, Sailor Moon, Cowboy Bebop, Ranma 1/2. If you previously generated an image, generate a new one with a different pose. The image should be square, 1:1 aspect ratio.";

/** only runs after a Gemini reply, so the API key is known to be set */
export async function generateGeminiImage(reply: string) {
    const { apikey, image_model } = config.apis.googleai;
    const imageModel = new GoogleGenerativeAI(apikey!).getGenerativeModel({ model: image_model });
    const prompt = `${IMAGE_DESCRIPTION} The image should reflect an expression accompanying the following text response: ${reply} Do not add the text in the image.`;
    const { response } = await imageModel.generateContent(prompt);
    const image = response.candidates![0].content.parts.find((part) => part.inlineData)?.inlineData;
    if (!image) throw new Error(`Image generation failed, no image returned. Response: ${JSON.stringify(response)}`);
    return Buffer.from(image.data, 'base64');
}
