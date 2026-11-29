import { Platform } from "react-native";

const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim();

export const API_BASE_URL =
  configuredUrl ||
  (Platform.OS === "android"
    ? "http://10.0.2.2:3001"
    : "http://127.0.0.1:3001");

export async function apiRequest(path, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      signal: controller.signal,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(
        result.error || `API request failed with status ${response.status}.`
      );
    }
    return result;
  } finally {
    clearTimeout(timer);
  }
}
