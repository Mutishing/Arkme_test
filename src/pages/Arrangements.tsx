const [showApiConfig, setShowApiConfig] = useState(false);
const [apiConfig, setApiConfig] = useState(() => {
    const saved = localStorage.getItem('arrangement_api_config');
    if (saved) return JSON.parse(saved);
    return {
        endpoint: 'https://api.openai.com/v1/chat/completions',
        key: '',
        model: 'gpt-3.5-turbo'
    };
});

const [aiInput, setAiInput] = useState('');
const [aiLoading, setAiLoading] = useState(false);
const [pendingArrangement, setPendingArrangement] = useState<{
    title: string;
    dueDate?: string;
    location?: string;
    persons?: string[];
} | null>(null);

import React from "react";
import { cn } from "@/lib/utils";
import { usePreferences } from "@/settings/preferences";

type ArrangementStatus = "todo" | "done" | "later";

type ArrangementItem = {
  id: string;
  title: string;
  detail: string;
  status: ArrangementStatus;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
  snoozedAt?: number;
  scheduledTime?: string;
  location?: string;
  people?: string[];
  sourceMessage?: string;
  fromAi?: boolean;
};

type AiSettings = {
  endpoint: string;
  apiKey: string;
  model: string;
};

type AiRecognizedArrangement = {
  title: string;
  time: string;
  location: string;
  people: string[];
  note: string;
  sourceMessage: string;
};

const arrangementsStorageKey = "arkme-demo.arrangements.v0.1";
const aiSettingsStorageKey = "arkme-demo.arrangements.aiSettings.v0.2";
const defaultAiEndpoint = "https://api.openai.com/v1/chat/completions";
const defaultAiModel = "gpt-3.5-turbo";

function normalizeArrangement(value: unknown): ArrangementItem | null {
  if (!value || typeof value !== "object") return null;

  const item = value as Partial<ArrangementItem>;
  if (
    typeof item.id !== "string" ||
    typeof item.title !== "string" ||
    typeof item.detail !== "string" ||
    (item.status !== "todo" && item.status !== "done" && item.status !== "later") ||
    typeof item.createdAt !== "number" ||
    typeof item.updatedAt !== "number" ||
    !Number.isFinite(item.createdAt) ||
    !Number.isFinite(item.updatedAt)
  ) {
    return null;
  }

  return {
    id: item.id,
    title: item.title,
    detail: item.detail,
    status: item.status,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    ...(typeof item.completedAt === "number" && Number.isFinite(item.completedAt)
      ? { completedAt: item.completedAt }
      : {}),
    ...(typeof item.snoozedAt === "number" && Number.isFinite(item.snoozedAt)
      ? { snoozedAt: item.snoozedAt }
      : {}),
    ...(typeof item.scheduledTime === "string" ? { scheduledTime: item.scheduledTime } : {}),
    ...(typeof item.location === "string" ? { location: item.location } : {}),
    ...(Array.isArray(item.people)
      ? {
          people: item.people
            .filter((person): person is string => typeof person === "string")
            .map((person) => person.trim())
            .filter(Boolean),
        }
      : {}),
    ...(typeof item.sourceMessage === "string" ? { sourceMessage: item.sourceMessage } : {}),
    ...(typeof item.fromAi === "boolean" ? { fromAi: item.fromAi } : {}),
  };
}

function getInitialArrangements() {
  if (typeof window === "undefined") return [];

  try {
    const storedValue = window.localStorage.getItem(arrangementsStorageKey);
    if (!storedValue) return [];
    const parsedValue = JSON.parse(storedValue);
    if (!Array.isArray(parsedValue)) return [];
    return parsedValue
      .map(normalizeArrangement)
      .filter((item): item is ArrangementItem => Boolean(item))
      .sort((left, right) => right.updatedAt - left.updatedAt);
  } catch {
    return [];
  }
}

function persistArrangements(items: ArrangementItem[]) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(arrangementsStorageKey, JSON.stringify(items));
  } catch {
    // Keep the in-memory list if localStorage is unavailable.
  }
}

function getInitialAiSettings(): AiSettings {
  if (typeof window === "undefined") {
    return {
      endpoint: defaultAiEndpoint,
      apiKey: "",
      model: defaultAiModel,
    };
  }

  try {
    const storedValue = window.localStorage.getItem(aiSettingsStorageKey);
    if (!storedValue) {
      return {
        endpoint: defaultAiEndpoint,
        apiKey: "",
        model: defaultAiModel,
      };
    }

    const parsedValue = JSON.parse(storedValue) as Partial<AiSettings>;
    return {
      endpoint:
        typeof parsedValue.endpoint === "string" && parsedValue.endpoint.trim()
          ? parsedValue.endpoint.trim()
          : defaultAiEndpoint,
      apiKey: typeof parsedValue.apiKey === "string" ? parsedValue.apiKey : "",
      model:
        typeof parsedValue.model === "string" && parsedValue.model.trim()
          ? parsedValue.model.trim()
          : defaultAiModel,
    };
  } catch {
    return {
      endpoint: defaultAiEndpoint,
      apiKey: "",
      model: defaultAiModel,
    };
  }
}

function persistAiSettings(settings: AiSettings) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(aiSettingsStorageKey, JSON.stringify(settings));
  } catch {
    // Keep the visible settings if localStorage is unavailable.
  }
}

function makeArrangementId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `arrangement-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function Arrangements() {
  const { resolvedLocale, t } = usePreferences();
  const [items, setItems] = React.useState(getInitialArrangements);
  const [aiSettings, setAiSettings] = React.useState(getInitialAiSettings);
  const [draftTitle, setDraftTitle] = React.useState("");
  const [draftDetail, setDraftDetail] = React.useState("");
  const [aiMessage, setAiMessage] = React.useState("");
  const [recognitionResult, setRecognitionResult] =
    React.useState<AiRecognizedArrangement | null>(null);
  const [recognitionError, setRecognitionError] = React.useState("");
  const [recognizing, setRecognizing] = React.useState(false);
  const [showSettings, setShowSettings] = React.useState(false);

  React.useEffect(() => {
    persistArrangements(items);
  }, [items]);

  React.useEffect(() => {
    persistAiSettings(aiSettings);
  }, [aiSettings]);

  const sortedItems = React.useMemo(
    () => [...items].sort((left, right) => right.updatedAt - left.updatedAt),
    [items]
  );
  const todoItems = sortedItems.filter((item) => item.status === "todo");
  const laterItems = sortedItems.filter((item) => item.status === "later");
  const doneItems = sortedItems.filter((item) => item.status === "done");
  const hasApiKey = aiSettings.apiKey.trim().length > 0;

  const createArrangement = (item: {
    title: string;
    detail?: string;
    scheduledTime?: string;
    location?: string;
    people?: string[];
    sourceMessage?: string;
    fromAi?: boolean;
  }) => {
    const title = item.title.trim();
    if (!title) return;

    const now = Date.now();
    setItems((current) => [
      {
        id: makeArrangementId(),
        title,
        detail: item.detail?.trim() ?? "",
        status: "todo",
        createdAt: now,
        updatedAt: now,
        ...(item.scheduledTime?.trim() ? { scheduledTime: item.scheduledTime.trim() } : {}),
        ...(item.location?.trim() ? { location: item.location.trim() } : {}),
        ...(item.people && item.people.length > 0 ? { people: item.people } : {}),
        ...(item.sourceMessage?.trim() ? { sourceMessage: item.sourceMessage.trim() } : {}),
        ...(item.fromAi ? { fromAi: true } : {}),
      },
      ...current,
    ]);
  };

  const addArrangement = () => {
    createArrangement({
      title: draftTitle,
      detail: draftDetail,
    });
    setDraftTitle("");
    setDraftDetail("");
  };

  const recognizeArrangement = async () => {
    const message = aiMessage.trim();
    if (!message || recognizing) return;

    if (!hasApiKey) {
      setRecognitionError(t("arrangements.aiMissingKey"));
      setShowSettings(true);
      return;
    }

    setRecognizing(true);
    setRecognitionError("");
    setRecognitionResult(null);

    try {
      const response = await fetch(aiSettings.endpoint.trim() || defaultAiEndpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${aiSettings.apiKey.trim()}`,
        },
        body: JSON.stringify({
          model: aiSettings.model.trim() || defaultAiModel,
          temperature: 0.1,
          messages: buildRecognitionMessages(message),
        }),
      });
      const responseData: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          getApiErrorMessage(responseData) ||
            formatTemplate(t("arrangements.aiHttpError"), {
              status: String(response.status),
            })
        );
      }

      const content = getChatCompletionContent(responseData);
      if (!content) {
        throw new Error(t("arrangements.aiEmptyResponse"));
      }

      setRecognitionResult(parseRecognizedArrangement(content, message));
    } catch (error) {
      setRecognitionError(
        error instanceof Error ? error.message : t("arrangements.aiUnknownError")
      );
    } finally {
      setRecognizing(false);
    }
  };

  const confirmRecognition = () => {
    if (!recognitionResult) return;

    createArrangement({
      title: recognitionResult.title,
      detail: recognitionResult.note,
      scheduledTime: recognitionResult.time,
      location: recognitionResult.location,
      people: recognitionResult.people,
      sourceMessage: recognitionResult.sourceMessage,
      fromAi: true,
    });
    setAiMessage("");
    setRecognitionResult(null);
    setRecognitionError("");
  };

  const setArrangementStatus = (id: string, status: ArrangementStatus) => {
    const now = Date.now();
    setItems((current) =>
      current.map((item) => {
        if (item.id !== id) return item;
        return {
          ...item,
          status,
          updatedAt: now,
          ...(status === "done" ? { completedAt: now } : { completedAt: undefined }),
          ...(status === "later" ? { snoozedAt: now } : { snoozedAt: undefined }),
        };
      })
    );
  };

  const empty = items.length === 0;

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-bg">
      <header className="shrink-0 bg-bg px-4 pb-2 pt-4">
        <div className="flex items-end justify-between">
          <div className="min-w-0">
            <p className="text-[13px] font-medium leading-5 text-primary">
              {t("arrangements.version")}
            </p>
            <h1 className="mt-0.5 text-[28px] font-bold leading-9 text-text">
              {t("arrangements.title")}
            </h1>
          </div>
          <div className="flex shrink-0 items-end gap-3 pb-1">
            <div className="text-right">
              <p className="text-[22px] font-semibold leading-7 text-text">
                {todoItems.length}
              </p>
              <p className="text-[11px] leading-4 text-text-tertiary">
                {t("arrangements.todoCount")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className="mb-0.5 flex h-9 w-9 items-center justify-center rounded-full bg-surface text-text-muted shadow-[var(--mine-card-shadow)] transition active:scale-[0.96]"
              aria-label={t("arrangements.settings")}
            >
              <GearIcon className="h-[18px] w-[18px]" />
            </button>
          </div>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <section className="rounded-[12px] bg-surface px-3 pb-3 pt-3 shadow-[var(--mine-card-shadow)]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                <SparkleIcon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-[15px] font-semibold leading-5 text-text">
                  {t("arrangements.aiTitle")}
                </h2>
                <p className="truncate text-[11px] leading-4 text-text-tertiary">
                  {hasApiKey
                    ? formatTemplate(t("arrangements.aiModelReady"), {
                        model: aiSettings.model.trim() || defaultAiModel,
                      })
                    : t("arrangements.aiNeedsSetup")}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="shrink-0 text-[13px] font-medium leading-5 text-primary transition active:scale-[0.96]"
              onClick={() => setShowSettings(true)}
            >
              {t("arrangements.settings")}
            </button>
          </div>

          <textarea
            value={aiMessage}
            onChange={(event) => {
              setAiMessage(event.target.value);
              setRecognitionError("");
            }}
            placeholder={t("arrangements.aiPlaceholder")}
            className="mt-3 min-h-[76px] w-full resize-none rounded-[10px] bg-bg px-3 py-2 text-[15px] leading-6 text-text outline-none placeholder:text-input-placeholder focus:bg-input-bg-focus"
          />

          {recognitionError && (
            <div className="mt-2 rounded-[10px] bg-primary-soft px-3 py-2 text-[12px] leading-5 text-primary">
              {recognitionError}
            </div>
          )}

          {recognitionResult && (
            <AiRecognitionResultCard
              result={recognitionResult}
              onCancel={() => setRecognitionResult(null)}
              onConfirm={confirmRecognition}
            />
          )}

          <button
            type="button"
            onClick={recognizeArrangement}
            disabled={!aiMessage.trim() || recognizing}
            className={cn(
              "mt-3 flex h-10 w-full items-center justify-center rounded-[10px] text-[15px] font-semibold transition active:scale-[0.98]",
              aiMessage.trim() && !recognizing
                ? "bg-primary text-on-primary"
                : "bg-surface-muted text-text-disabled"
            )}
          >
            {recognizing ? t("arrangements.aiRecognizing") : t("arrangements.aiRecognize")}
          </button>
        </section>

        <section className="mt-3 rounded-[12px] bg-surface px-3 pb-3 pt-3 shadow-[var(--mine-card-shadow)]">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
              <PlusIcon className="h-4 w-4" />
            </span>
            <input
              value={draftTitle}
              onChange={(event) => setDraftTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  addArrangement();
                }
              }}
              placeholder={t("arrangements.titlePlaceholder")}
              className="h-9 min-w-0 flex-1 bg-transparent text-[16px] leading-6 text-text outline-none placeholder:text-input-placeholder"
            />
          </div>
          <input
            value={draftDetail}
            onChange={(event) => setDraftDetail(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                addArrangement();
              }
            }}
            placeholder={t("arrangements.detailPlaceholder")}
            className="mt-2 h-9 w-full rounded-[10px] bg-bg px-3 text-[14px] leading-5 text-text outline-none placeholder:text-input-placeholder focus:bg-input-bg-focus"
          />
          <button
            type="button"
            onClick={addArrangement}
            disabled={!draftTitle.trim()}
            className={cn(
              "mt-3 flex h-10 w-full items-center justify-center rounded-[10px] text-[15px] font-semibold transition active:scale-[0.98]",
              draftTitle.trim()
                ? "bg-primary text-on-primary"
                : "bg-surface-muted text-text-disabled"
            )}
          >
            {t("arrangements.add")}
          </button>
        </section>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <ArrangementStat label={t("arrangements.todo")} value={todoItems.length} />
          <ArrangementStat label={t("arrangements.later")} value={laterItems.length} />
          <ArrangementStat label={t("arrangements.done")} value={doneItems.length} />
        </div>

        {empty ? (
          <ArrangementEmptyState />
        ) : (
          <div className="mt-5 space-y-5">
            <ArrangementSection
              title={t("arrangements.todo")}
              items={todoItems}
              resolvedLocale={resolvedLocale}
              emptyLabel={t("arrangements.todoEmpty")}
              onComplete={(id) => setArrangementStatus(id, "done")}
              onRestore={(id) => setArrangementStatus(id, "todo")}
              onLater={(id) => setArrangementStatus(id, "later")}
            />
            <ArrangementSection
              title={t("arrangements.later")}
              items={laterItems}
              resolvedLocale={resolvedLocale}
              emptyLabel={t("arrangements.laterEmpty")}
              onComplete={(id) => setArrangementStatus(id, "done")}
              onRestore={(id) => setArrangementStatus(id, "todo")}
              onLater={(id) => setArrangementStatus(id, "later")}
            />
            <ArrangementSection
              title={t("arrangements.done")}
              items={doneItems}
              resolvedLocale={resolvedLocale}
              emptyLabel={t("arrangements.doneEmpty")}
              onComplete={(id) => setArrangementStatus(id, "done")}
              onRestore={(id) => setArrangementStatus(id, "todo")}
              onLater={(id) => setArrangementStatus(id, "later")}
            />
          </div>
        )}
      </div>

      {showSettings && (
        <AiSettingsSheet
          settings={aiSettings}
          onChange={setAiSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}

function ArrangementStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-[12px] bg-surface px-3 py-2.5 shadow-[var(--mine-card-shadow)]">
      <p className="text-[19px] font-semibold leading-6 text-text">{value}</p>
      <p className="mt-0.5 truncate text-[11px] leading-4 text-text-tertiary">
        {label}
      </p>
    </div>
  );
}

function ArrangementEmptyState() {
  const { t } = usePreferences();

  return (
    <section className="mt-14 px-8 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-surface text-primary shadow-[var(--mine-card-shadow)]">
        <BellIcon className="h-6 w-6" />
      </div>
      <h2 className="mt-4 text-[16px] font-semibold leading-6 text-text">
        {t("arrangements.emptyTitle")}
      </h2>
      <p className="mt-1 text-[13px] leading-5 text-text-muted">
        {t("arrangements.emptyDesc")}
      </p>
    </section>
  );
}

function AiRecognitionResultCard({
  result,
  onCancel,
  onConfirm,
}: {
  result: AiRecognizedArrangement;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = usePreferences();

  return (
    <div className="mt-3 border-t border-border-light pt-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[13px] font-semibold leading-5 text-text-muted">
          {t("arrangements.aiResult")}
        </h3>
        <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-medium leading-4 text-primary">
          {t("arrangements.waitingConfirm")}
        </span>
      </div>
      <div className="mt-2 space-y-1.5">
        <ResultLine label={t("arrangements.fieldTitle")} value={result.title} />
        <ResultLine label={t("arrangements.fieldTime")} value={result.time} />
        <ResultLine label={t("arrangements.fieldLocation")} value={result.location} />
        <ResultLine
          label={t("arrangements.fieldPeople")}
          value={result.people.length > 0 ? result.people.join("、") : ""}
        />
        <ResultLine label={t("arrangements.fieldNote")} value={result.note} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          className="h-9 rounded-[10px] bg-bg text-[14px] font-medium text-text-muted transition active:scale-[0.98]"
          onClick={onCancel}
        >
          {t("arrangements.cancelResult")}
        </button>
        <button
          type="button"
          className="h-9 rounded-[10px] bg-primary text-[14px] font-semibold text-on-primary transition active:scale-[0.98]"
          onClick={onConfirm}
        >
          {t("arrangements.confirmResult")}
        </button>
      </div>
    </div>
  );
}

function ResultLine({ label, value }: { label: string; value: string }) {
  const { t } = usePreferences();
  const displayValue = value.trim() || t("arrangements.fieldEmpty");

  return (
    <div className="flex gap-2 text-[13px] leading-5">
      <span className="w-[46px] shrink-0 text-text-tertiary">{label}</span>
      <span className="min-w-0 flex-1 break-words text-text">{displayValue}</span>
    </div>
  );
}

function AiSettingsSheet({
  settings,
  onChange,
  onClose,
}: {
  settings: AiSettings;
  onChange: (settings: AiSettings) => void;
  onClose: () => void;
}) {
  const { t } = usePreferences();

  const updateSetting = (key: keyof AiSettings, value: string) => {
    onChange({
      ...settings,
      [key]: value,
    });
  };

  return (
    <div className="absolute inset-0 z-50 flex flex-col justify-end">
      <button
        type="button"
        className="absolute inset-0 bg-overlay-light"
        onClick={onClose}
        aria-label={t("arrangements.closeSettings")}
      />
      <section className="relative max-h-[84%] overflow-y-auto rounded-t-[22px] bg-surface px-4 pb-5 pt-4 shadow-[0_-14px_36px_rgba(0,0,0,0.16)]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-[20px] font-semibold leading-7 text-text">
              {t("arrangements.settingsTitle")}
            </h2>
            <p className="mt-1 text-[12px] leading-5 text-text-muted">
              {t("arrangements.settingsDesc")}
            </p>
          </div>
          <button
            type="button"
            className="flex h-9 shrink-0 items-center rounded-full px-3 text-[14px] font-medium text-primary transition active:scale-[0.96]"
            onClick={onClose}
          >
            {t("common.done")}
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <SettingsField
            label={t("arrangements.endpoint")}
            value={settings.endpoint}
            placeholder={defaultAiEndpoint}
            onChange={(value) => updateSetting("endpoint", value)}
          />
          <SettingsField
            label={t("arrangements.apiKey")}
            value={settings.apiKey}
            placeholder={t("arrangements.apiKeyPlaceholder")}
            type="password"
            onChange={(value) => updateSetting("apiKey", value)}
          />
          <SettingsField
            label={t("arrangements.model")}
            value={settings.model}
            placeholder={defaultAiModel}
            onChange={(value) => updateSetting("model", value)}
          />
        </div>

        <button
          type="button"
          className="mt-3 h-10 w-full rounded-[10px] bg-bg text-[14px] font-medium text-text-muted transition active:scale-[0.98]"
          onClick={() =>
            onChange({
              endpoint: defaultAiEndpoint,
              apiKey: settings.apiKey,
              model: defaultAiModel,
            })
          }
        >
          {t("arrangements.restoreDefaults")}
        </button>
      </section>
    </div>
  );
}

function SettingsField({
  label,
  value,
  placeholder,
  type = "text",
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  type?: "text" | "password";
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[12px] font-medium leading-4 text-text-tertiary">
        {label}
      </span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="h-11 w-full rounded-[10px] bg-bg px-3 text-[14px] leading-5 text-text outline-none placeholder:text-input-placeholder focus:bg-input-bg-focus"
      />
    </label>
  );
}

function ArrangementSection({
  title,
  items,
  resolvedLocale,
  emptyLabel,
  onComplete,
  onRestore,
  onLater,
}: {
  title: string;
  items: ArrangementItem[];
  resolvedLocale: string;
  emptyLabel: string;
  onComplete: (id: string) => void;
  onRestore: (id: string) => void;
  onLater: (id: string) => void;
}) {
  if (items.length === 0) {
    return (
      <section>
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="text-[13px] font-semibold leading-5 text-text-muted">{title}</h2>
        </div>
        <div className="rounded-[12px] bg-surface px-3 py-3 text-[13px] leading-5 text-text-tertiary">
          {emptyLabel}
        </div>
      </section>
    );
  }

  return (
    <section>
      <div className="mb-2 flex items-center justify-between px-1">
        <h2 className="text-[13px] font-semibold leading-5 text-text-muted">{title}</h2>
        <span className="text-[11px] leading-4 text-text-tertiary">{items.length}</span>
      </div>
      <div className="overflow-hidden rounded-[12px] bg-surface shadow-[var(--mine-card-shadow)]">
        {items.map((item) => (
          <ArrangementRow
            key={item.id}
            item={item}
            resolvedLocale={resolvedLocale}
            onComplete={onComplete}
            onRestore={onRestore}
            onLater={onLater}
          />
        ))}
      </div>
    </section>
  );
}

function ArrangementRow({
  item,
  resolvedLocale,
  onComplete,
  onRestore,
  onLater,
}: {
  item: ArrangementItem;
  resolvedLocale: string;
  onComplete: (id: string) => void;
  onRestore: (id: string) => void;
  onLater: (id: string) => void;
}) {
  const { t } = usePreferences();
  const done = item.status === "done";
  const later = item.status === "later";
  const metaItems = getArrangementMetaItems(item, t);

  return (
    <div className="flex min-h-[70px] border-b border-border-light px-3 py-3 last:border-b-0">
      <button
        type="button"
        onClick={() => (done ? onRestore(item.id) : onComplete(item.id))}
        className={cn(
          "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition active:scale-[0.94]",
          done
            ? "border-primary bg-primary text-on-primary"
            : "border-border-strong bg-surface text-transparent"
        )}
        aria-label={done ? t("arrangements.markTodo") : t("arrangements.markDone")}
      >
        <CheckIcon className="h-3.5 w-3.5" />
      </button>

      <div className="ml-3 min-w-0 flex-1">
        <div className="flex min-w-0 items-start gap-1.5">
          <p
            className={cn(
              "min-w-0 flex-1 break-words text-[15px] font-medium leading-5",
              done ? "text-text-tertiary line-through" : "text-text"
            )}
          >
            {item.title}
          </p>
          {item.fromAi && (
            <span className="mt-0.5 shrink-0 rounded-full bg-primary-soft px-1.5 py-0.5 text-[9px] font-medium leading-3 text-primary">
              AI
            </span>
          )}
        </div>
        {item.detail && (
          <p className="mt-1 break-words text-[12px] leading-4 text-text-muted">
            {item.detail}
          </p>
        )}
        {metaItems.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {metaItems.map((meta) => (
              <span
                key={meta}
                className="max-w-full truncate rounded-full bg-bg px-2 py-0.5 text-[11px] leading-4 text-text-muted"
              >
                {meta}
              </span>
            ))}
          </div>
        )}
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-[11px] leading-4 text-text-tertiary">
            {formatArrangementTime(item, resolvedLocale, t)}
          </span>
          <div className="flex shrink-0 items-center gap-2">
            {later ? (
              <button
                type="button"
                className="text-[12px] font-medium leading-4 text-primary transition active:scale-[0.96]"
                onClick={() => onRestore(item.id)}
              >
                {t("arrangements.resume")}
              </button>
            ) : (
              !done && (
                <button
                  type="button"
                  className="text-[12px] font-medium leading-4 text-text-tertiary transition active:scale-[0.96]"
                  onClick={() => onLater(item.id)}
                >
                  {t("arrangements.defer")}
                </button>
              )
            )}
            {done && (
              <button
                type="button"
                className="text-[12px] font-medium leading-4 text-primary transition active:scale-[0.96]"
                onClick={() => onRestore(item.id)}
              >
                {t("arrangements.markTodo")}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function getArrangementMetaItems(item: ArrangementItem, t: (key: string) => string) {
  const result: string[] = [];
  if (item.scheduledTime) {
    result.push(`${t("arrangements.fieldTime")}${item.scheduledTime}`);
  }
  if (item.location) {
    result.push(`${t("arrangements.fieldLocation")}${item.location}`);
  }
  if (item.people && item.people.length > 0) {
    result.push(`${t("arrangements.fieldPeople")}${item.people.join("、")}`);
  }
  return result;
}

function formatArrangementTime(
  item: ArrangementItem,
  resolvedLocale: string,
  t: (key: string) => string
) {
  const time = item.completedAt ?? item.snoozedAt ?? item.updatedAt;
  const dateText = new Intl.DateTimeFormat(resolvedLocale, {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(time);

  if (item.status === "done") return `${t("arrangements.completedAt")} ${dateText}`;
  if (item.status === "later") return `${t("arrangements.deferredAt")} ${dateText}`;
  return `${t("arrangements.createdAt")} ${dateText}`;
}

function buildRecognitionMessages(message: string) {
  const today = new Date().toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "long",
  });

  return [
    {
      role: "system",
      content:
        "你是即我 App 的安排信息识别助手。请从用户消息中提取一条安排，必须只返回 JSON，不要返回 Markdown。JSON 字段为 title、time、location、people、note。title 是短标题；time 是相对或绝对时间，没有则为空字符串；location 是地点，没有则为空字符串；people 是相关人员字符串数组；note 是补充说明，没有则为空字符串。",
    },
    {
      role: "user",
      content: `当前日期：${today}\n用户消息：${message}`,
    },
  ];
}

function getApiErrorMessage(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const record = value as Record<string, unknown>;
  const error = record.error;
  if (!error || typeof error !== "object" || Array.isArray(error)) return "";
  const errorRecord = error as Record<string, unknown>;
  return typeof errorRecord.message === "string" ? errorRecord.message : "";
}

function getChatCompletionContent(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.choices)) return "";
  const [firstChoice] = record.choices;
  if (!firstChoice || typeof firstChoice !== "object" || Array.isArray(firstChoice)) {
    return "";
  }
  const choiceRecord = firstChoice as Record<string, unknown>;
  const message = choiceRecord.message;
  if (!message || typeof message !== "object" || Array.isArray(message)) return "";
  const messageRecord = message as Record<string, unknown>;
  return typeof messageRecord.content === "string" ? messageRecord.content : "";
}

function parseRecognizedArrangement(content: string, sourceMessage: string) {
  const jsonText = extractJsonText(content);
  let parsedValue: unknown;

  try {
    parsedValue = JSON.parse(jsonText);
  } catch {
    parsedValue = null;
  }

  if (!parsedValue || typeof parsedValue !== "object" || Array.isArray(parsedValue)) {
    return {
      title: sourceMessage,
      time: "",
      location: "",
      people: [],
      note: content.trim(),
      sourceMessage,
    };
  }

  const record = parsedValue as Record<string, unknown>;
  const title = getStringField(record, ["title", "标题", "name"]) || sourceMessage;

  return {
    title,
    time: getStringField(record, ["time", "时间", "scheduledTime", "due"]),
    location: getStringField(record, ["location", "地点", "place"]),
    people: getPeopleField(record, ["people", "人员", "persons", "participants"]),
    note: getStringField(record, ["note", "备注", "detail", "description"]),
    sourceMessage,
  };
}

function extractJsonText(content: string) {
  const fencedMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const rawText = fencedMatch?.[1] ?? content;
  const start = rawText.indexOf("{");
  const end = rawText.lastIndexOf("}");

  if (start >= 0 && end > start) {
    return rawText.slice(start, end + 1);
  }

  return rawText;
}

function getStringField(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function getPeopleField(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (Array.isArray(value)) {
      return value
        .filter((person): person is string => typeof person === "string")
        .map((person) => person.trim())
        .filter(Boolean);
    }
    if (typeof value === "string" && value.trim()) {
      return value
        .split(/[、,，]/)
        .map((person) => person.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function formatTemplate(template: string, values: Record<string, string>) {
  return template.replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match);
}

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function BellIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

function GearIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 15.5A3.5 3.5 0 1 0 12 8a3.5 3.5 0 0 0 0 7.5Z" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 .6 1.7 1.7 0 0 0-.4 1.1V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-.6-1A1.7 1.7 0 0 0 2.9 13H3a2 2 0 1 1 0-4h-.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.88l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-.6 1.7 1.7 0 0 0 .4-1.1V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.88-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.14.37.36.7.66.96.3.26.68.4 1.07.4H21a2 2 0 1 1 0 4h.09a1.7 1.7 0 0 0-1.69.64Z" />
    </svg>
  );
}

function SparkleIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3l1.6 4.3L18 9l-4.4 1.7L12 15l-1.6-4.3L6 9l4.4-1.7L12 3Z" />
      <path d="M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14Z" />
      <path d="M5 14l.6 1.4L7 16l-1.4.6L5 18l-.6-1.4L3 16l1.4-.6L5 14Z" />
    </svg>
  );
}
