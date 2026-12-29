import { defineTranslations } from "@getpaseo/plugin/client";

export const messages = defineTranslations({ resources: {
  en: {
    loading: "Loading…", reset: "Reset settings", retry: "Reload settings",
    failed: "Could not load settings.", save: "Save", saved: "Saved", saving: "Saving…",
    prompt: "Suggestion prompt", restore: "Use built-in prompt",
    fixed: "Fixed instructions", fixedHint: "The plugin always appends this text. Conversation and document data arrive separately.",
    documents: "Always read", hint: "One absolute host path per line. Leave blank to read no files here.",
    workspace: "Working folder", workspaceHint: "One name per line. Use the nearest single match up to the Git root, or only this folder outside Git.",
    turns: "Recent turns", model: "Codex model", modelHint: "Codex default", effort: "Reasoning effort",
    advanced: "Advanced", rules: "Document rules", advancedHint: "One JSON rule per line for explicit roots or chat conditions. See docs/details.md for examples.",
    privacy: "One Codex request per eligible reply. Codex receives the prompt, chat and selected text. The host keeps a copy of the text.",
    invalid: "Check the prompt (1–16,000 characters), document rules, model and turns (1–100).",
    conflict: "Could not save. Reload the settings and try again.",
    low: "Low", medium: "Medium", high: "High", xhigh: "Extra high",
  },
  ko: {
    loading: "불러오는 중…", reset: "설정 초기화", retry: "설정 다시 불러오기",
    failed: "설정을 불러오지 못했어요.", save: "저장", saved: "저장됨", saving: "저장 중…",
    prompt: "제안 프롬프트", restore: "기본 프롬프트(영어) 쓰기",
    fixed: "고정 지시문", fixedHint: "프롬프트 뒤에 항상 붙는 원문이에요. 대화와 문서 내용은 별도로 보내요.",
    documents: "항상 읽을 문서", hint: "호스트의 절대 경로를 한 줄에 하나씩 적으세요. 비워 두면 건너뛰어요.",
    workspace: "작업 폴더에서 찾을 문서", workspaceHint: "한 줄에 이름 하나씩 적으세요. Git 최상위까지 가장 가까운 하나만 읽어요. Git 밖에서는 작업 폴더만 봐요.",
    turns: "최근 대화 턴 수", model: "Codex 모델", modelHint: "Codex 기본 모델", effort: "추론 수준",
    advanced: "고급", rules: "문서 선택 규칙", advancedHint: "검색 범위나 대화 조건을 JSON으로 한 줄에 하나씩 적으세요. docs/details.md에 예시가 있어요.",
    privacy: "제안을 만들 때마다 Codex에 프롬프트, 대화와 선택한 문서 내용을 한 번 보내요. 호스트에 문서 사본이 남아요.",
    invalid: "프롬프트(1~16,000자), 문서 규칙, 모델과 턴 수(1~100)를 확인하세요.",
    conflict: "저장하지 못했어요. 설정을 다시 불러오고 시도하세요.",
    low: "낮음", medium: "보통", high: "높음", xhigh: "매우 높음",
  },
} });
