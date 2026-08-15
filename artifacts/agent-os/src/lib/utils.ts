import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { format, parseISO } from "date-fns";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(dateString: string | null | undefined) {
  if (!dateString) return "";
  try {
    return format(parseISO(dateString), "MMM d, yyyy HH:mm:ss");
  } catch (e) {
    return dateString;
  }
}

export function formatTimeOnly(dateString: string | null | undefined) {
  if (!dateString) return "";
  try {
    return format(parseISO(dateString), "HH:mm:ss.SSS");
  } catch (e) {
    return dateString;
  }
}
