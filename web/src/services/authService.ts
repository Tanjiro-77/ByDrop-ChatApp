import axios from "axios";
import { API_URL } from "../constants";

export const login = async (email: string, password: string): Promise<{ token: string }> => {
  try {
    const response = await axios.post(`${API_URL}/auth/login`, {
      email,
      password,
    });
    return response.data;
  } catch (error: any) {
    const msg = error?.response?.data?.msg || "Login failed. Please check your credentials.";
    throw new Error(msg);
  }
};

export const register = async (
  email: string,
  password: string,
  name: string,
  avatar?: string | null,
  phoneNumber?: string
): Promise<{ token: string }> => {
  try {
    const response = await axios.post(`${API_URL}/auth/register`, {
      email,
      password,
      name,
      avatar,
      ...(phoneNumber ? { phoneNumber } : {}),
    });
    return response.data;
  } catch (error: any) {
    const msg = error?.response?.data?.msg || "Registration failed";
    throw new Error(msg);
  }
};
