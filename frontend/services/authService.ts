import axios from 'axios';
import { API_URL } from "../constants";

const AUTH_TIMEOUT_MS = 35000;

function extractAuthErrorMessage(error: any, fallback: string): string {
    const serverMsg = error?.response?.data?.msg || error?.response?.data?.message;
    if (typeof serverMsg === "string" && serverMsg.trim()) {
        return serverMsg.trim();
    }
    if (error?.code === "ECONNABORTED" || /timeout/i.test(String(error?.message || ""))) {
        return "Server took too long to respond (waking up or offline). Please try again.";
    }
    if (error?.response?.status) {
        return `${fallback} (HTTP ${error.response.status})`;
    }
    if (typeof error?.message === "string" && /network error/i.test(error.message)) {
        return "Cannot reach server. Please check your internet connection or API URL.";
    }
    return error?.message || fallback;
}

export const login = async (email: string, password: string): Promise<{ token: string }> => {
    try {
        const response = await axios.post(`${API_URL}/auth/login`, {
            email,
            password
        }, { timeout: AUTH_TIMEOUT_MS })
        return response.data;
    } catch (error: any) {
        throw new Error(extractAuthErrorMessage(error, "Login failed"));
    }
}

export const loginWithPhone = async (phoneNumber: string, password: string): Promise<{ token: string }> => {
    try {
        const response = await axios.post(`${API_URL}/auth/phone/login`, {
            phoneNumber,
            password,
        }, { timeout: AUTH_TIMEOUT_MS });
        return response.data;
    } catch (error: any) {
        throw new Error(extractAuthErrorMessage(error, "Phone login failed"));
    }
};

export const register = async (email: string, password: string, name: string, avatar?: string | null, phoneNumber?: string): Promise<{ token: string }> => {
    try {
        const response = await axios.post(`${API_URL}/auth/register`, {
            email,
            password,
            name,
            avatar,
            ...(phoneNumber ? { phoneNumber } : {}),
        }, { timeout: AUTH_TIMEOUT_MS });
        return response.data;
    } catch (error: any) {
        throw new Error(extractAuthErrorMessage(error, "Registration failed"));
    }
};

export const registerWithPhone = async (
    phoneNumber: string,
    password: string,
    name: string,
    avatar?: string | null,
    email?: string
): Promise<{ token: string }> => {
    try {
        const response = await axios.post(`${API_URL}/auth/phone/register`, {
            phoneNumber,
            password,
            name,
            avatar,
            ...(email ? { email } : {}),
        }, { timeout: AUTH_TIMEOUT_MS });
        return response.data;
    } catch (error: any) {
        throw new Error(extractAuthErrorMessage(error, "Phone registration failed"));
    }
};

export const googleLogin = async (payload: {
    idToken?: string;
    accessToken?: string;
    email?: string;
    name?: string;
    avatar?: string;
    googleId?: string;
}): Promise<{ token: string; user?: any }> => {
    try {
        const response = await axios.post(`${API_URL}/auth/google`, payload, { timeout: AUTH_TIMEOUT_MS });
        return response.data;
    } catch (error: any) {
        throw new Error(extractAuthErrorMessage(error, "Google login failed"));
    }
};
