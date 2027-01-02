/** The dialog that hands out a link to a tank and opens one from somebody else. */
export const shareCopy = {
  title: "Share this tank",
  intro:
    "Anyone with the link or code can open a copy. They can’t change your tank or see your water tests and diary.",
  shorten: "Make a short link",
  storage:
    "This saves a public copy of the plan, including the tank name and any costs, on Waterline’s server. The link won’t expire.",
  failed: "Couldn’t make a short link. You can still copy the full link or code.",
  shortened: "Short link ready",
  link: "Link",
  copyLink: "Copy link",
  linkCopied: "Link copied",
  code: "Code",
  codeHint: "Use the code on forums that remove links.",
  copyCode: "Copy code",
  codeCopied: "Code copied",
  copyFailed: "Copying failed. Select the text and copy it.",
  importTitle: "Open a shared tank",
  importLabel: "Link or code",
  importHint: "You’ll open a new copy. Your tank stays unchanged.",
  importPlaceholder: "Paste link or code",
  importEmpty: "Paste a tank link or code.",
  importBad: "This link or code didn’t work. Check that you copied all of it and try again.",
  importButton: "Open tank",
  imported: (name: string) => `Opened ${name}`,
  found: (name: string, volume: string, animals: number) =>
    `${name}, ${volume}, ${animals === 1 ? "1 animal" : `${animals.toLocaleString("en-US")} animals`}`,
} as const;
