export type Language = "ts" | "python" | "shell" | "http" | "go" | "ruby" | "php" | "java" | "csharp";
export type Token = { text: string; kind: "plain" | "comment" | "string" | "keyword" };

const KEYWORDS: Record<Language, string> = {
  ts: "import|from|const|await|async|export|function|return|new|if",
  python: "from|import|def|return|raise|if|is|None",
  shell: "curl|git|docker|cd",
  http: "POST|GET",
  go: "if|defer|map|any|nil",
  ruby: "require|puts",
  php: "true",
  java: "var|new",
  csharp: "var|new|await|int",
};

const HASH_COMMENTS: Language[] = ["python", "shell", "http", "ruby"];

/** Splits code into tokens: strings stand out, keywords and comments step back. */
export function highlight(code: string, language: Language): Token[] {
  const comment = HASH_COMMENTS.includes(language) ? "(?<=^|\\s)#[^\\n]*" : "(?<!:)\\/\\/[^\\n]*";
  const string = "\"\"\"[\\s\\S]*?\"\"\"|\"(?:[^\"\\\\\\n]|\\\\.)*\"|'[^']*'|`[^`]*`";
  const pattern = new RegExp(`(${string})|(${comment})|(?<![\\w./-])(${KEYWORDS[language]})(?![\\w-])`, "gm");

  const tokens: Token[] = [];
  let end = 0;
  for (const m of code.matchAll(pattern)) {
    if (m.index > end) tokens.push({ text: code.slice(end, m.index), kind: "plain" });
    tokens.push({ text: m[0], kind: m[1] ? "string" : m[2] ? "comment" : "keyword" });
    end = m.index + m[0].length;
  }
  if (end < code.length) tokens.push({ text: code.slice(end), kind: "plain" });
  return tokens;
}

/** The same tokens, one list per line, for code with line numbers. */
export function highlightLines(code: string, language: Language): Token[][] {
  const lines: Token[][] = [[]];
  for (const token of highlight(code, language)) {
    token.text.split("\n").forEach((text, i) => {
      if (i > 0) lines.push([]);
      if (text) lines[lines.length - 1].push({ text, kind: token.kind });
    });
  }
  return lines;
}
