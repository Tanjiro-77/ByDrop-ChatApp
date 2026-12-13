import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from '../constants';
import { getAuthToken } from '../utils/secureStore';

const voiceTranscriptCache = new Map<string, string>();
const TRANSCRIPT_CACHE_PREFIX = '@bydrop_voice_transcript_';

export async function getCachedVoiceTranscript(messageId: string): Promise<string | null> {
    if (!messageId) return null;
    const mem = voiceTranscriptCache.get(messageId);
    if (mem !== undefined) return mem;
    try {
        const stored = await AsyncStorage.getItem(`${TRANSCRIPT_CACHE_PREFIX}${messageId}`);
        if (stored !== null) {
            voiceTranscriptCache.set(messageId, stored);
            return stored;
        }
    } catch {}
    return null;
}

export async function transcribeVoiceMessage(
    messageId: string
): Promise<{ success: boolean; transcript?: string; emptySpeech?: boolean; msg?: string }> {
    try {
        if (!messageId) return { success: false, msg: 'Invalid message' };
        const cached = await getCachedVoiceTranscript(messageId);
        if (cached !== null) {
            return { success: true, transcript: cached };
        }
        const token = await getAuthToken();
        if (!token) {
            return { success: false, msg: 'Authentication required' };
        }
        const response = await axios.post(
            `${API_URL}/api/transcribe`,
            { messageId },
            {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
                timeout: 30000,
            }
        );
        const payload = response.data;
        if (payload?.success) {
            const text = typeof payload.data?.transcript === 'string' ? payload.data.transcript.trim() : '';
            if (text) {
                voiceTranscriptCache.set(messageId, text);
                AsyncStorage.setItem(`${TRANSCRIPT_CACHE_PREFIX}${messageId}`, text).catch(() => {});
            }
            return {
                success: true,
                transcript: text,
                emptySpeech: Boolean(payload.data?.emptySpeech),
            };
        }
        return { success: false, msg: payload?.msg || 'Transcription failed' };
    } catch (error: any) {
        return {
            success: false,
            msg: error?.response?.data?.msg || error?.message || 'Transcription failed',
        };
    }
};

export const translateMessage = async (
    text: string,
    targetLang: string = 'es'
): Promise<{ success: boolean; data?: { translatedText: string; cached: boolean }; msg?: string }> => {
    try {
        const token = await getAuthToken();
        if (!token) {
            return { success: false, msg: 'Authentication required' };
        }
        const response = await axios.post(
            `${API_URL}/api/translate`,
            { text, targetLang },
            {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
                timeout: 10000,
            }
        );
        return response.data;
    } catch (error: any) {
        return {
            success: false,
            msg: error?.response?.data?.msg || error?.message || 'Translation failed',
        };
    }
};
