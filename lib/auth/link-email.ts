"use client";

// The address that a sign-in link was asked for, for the page that says to check it. It's only in this tab's memory: not in
// the address of the page, not stored, and gone after a reload.

let asked: string | null = null;

export const keepLinkEmail = (email: string | null) => void (asked = email);
export const linkEmail = (): string | null => asked;
