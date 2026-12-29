import { defineTranslations } from "@getpaseo/plugin/client";

export const messages = defineTranslations({ resources: {
  en: {
    loading: "Loading…", reset: "Reset settings", retry: "Reload settings",
    failed: "Could not load settings.", save: "Save", saved: "Saved", saving: "Saving…",
    intro: "Turn on the bulb in each chat you choose. Each eligible reply uses one Codex request, even if no draft appears.",
    documents: "Reference documents", turns: "Recent turns", model: "Codex model", effort: "Reasoning effort",
    extra: "Additional instructions", modelHint: "Codex default", extraHint: "Optional drafting preferences",
    hint: "Use one absolute path per line on the host. Leave blank to read no files.",
    privacy: "Codex receives the conversation, selected text and instructions. The host keeps a copy of the selected text. Only choose files you can share.",
    invalid: "Check the paths, model and turn count (1–100).",
    conflict: "Could not save. Reload the settings and try again.",
    low: "Low", medium: "Medium", high: "High", xhigh: "Extra high",
  },
  ko: {
    loading: "불러오는 중…", reset: "설정 초기화", retry: "설정 다시 불러오기",
    failed: "설정을 불러오지 못했어요.", save: "저장", saved: "저장됨", saving: "저장 중…",
    intro: "원하는 대화에서 전구를 켜세요. 제안을 만들 때마다 Codex를 한 번 호출해요. 제안이 비어도 사용량이 들어요.",
    documents: "참고 문서", turns: "최근 대화 턴 수", model: "Codex 모델", effort: "추론 수준",
    extra: "추가 지시문", modelHint: "Codex 기본 모델", extraHint: "원하는 작성 방식이 있으면 적어 주세요.",
    hint: "호스트의 절대 경로를 한 줄에 하나씩 적으세요. 비워 두면 파일을 읽지 않아요.",
    privacy: "대화, 선택한 문서 내용과 지시문을 Codex에 보내요. 호스트에 문서 사본이 남으니 공유해도 되는 파일만 고르세요.",
    invalid: "파일 경로, 모델과 턴 수(1~100)를 확인하세요.",
    conflict: "저장하지 못했어요. 설정을 다시 불러오고 시도하세요.",
    low: "낮음", medium: "보통", high: "높음", xhigh: "매우 높음",
  },
} });
