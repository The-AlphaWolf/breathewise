"use client";

import { useMemo, useState } from "react";
import { applyAiRanking } from "../lib/ai.ts";
import { type AirSnapshot, airUrl, type Coords } from "../lib/air.ts";
import { aqiLevel, LEVEL_LABELS } from "../lib/aqi.ts";
import { DEFAULT_CITY_ID, HERE_ID } from "../lib/cities.ts";
import { DEMO_SCENARIOS, type DemoId } from "../lib/demo.ts";
import { parseCoords } from "../lib/geo.ts";
import { fallbackAnswer, type QuestionId } from "../lib/questions.ts";
import { allActions, type HouseholdContext, planActions } from "../lib/rules.ts";
import { buildCommunityMessage } from "../lib/share.ts";
import { findBetterWindow } from "../lib/window.ts";
import { AirCard } from "./air-card.tsx";
import { AskPanel, type AskView } from "./ask-panel.tsx";
import { ContextForm, type Mode } from "./context-form.tsx";
import { CommunityShare, EmissionsEstimate } from "./extras.tsx";
import { BrandMark } from "./logo.tsx";
import { PlanSection } from "./plan-section.tsx";
import { ThemeToggle } from "./theme-toggle.tsx";
import { type AiState, useAiAnswer } from "./use-ai-answer.ts";
import { useLiveAir } from "./use-live-air.ts";

const DEFAULT_CONTEXT: HouseholdContext = {
  extraCaution: true,
  schoolRun: true,
  hasTransit: true,
  mustDrive: false,
  biomassCooking: false,
  lowBudget: true,
  ownsPurifier: false,
};

function requestSource(mode: Mode, demoId: DemoId, cityId: string, coords: Coords | null) {
  if (mode === "demo") return { mode, scenarioId: demoId };
  if (cityId === HERE_ID && coords !== null) return { mode: HERE_ID, lat: coords.lat, lon: coords.lon };
  return { mode, cityId };
}

function toAskView(ai: AiState | null, fallback: () => string | null): AskView {
  if (ai === null) return { status: "idle" };
  if (ai.status === "loading") return { status: "loading" };
  if (ai.status === "ok") return { status: "ok", summary: ai.ai.summary, answer: ai.ai.answer };
  return { status: "unavailable", message: ai.message, fallback: fallback() };
}

function placeholderText(mode: Mode, loading: boolean): string {
  return mode === "live" && loading
    ? "Your plan appears once the air data loads."
    : "Switch to demo data to see a sample plan.";
}

function communityMessage(air: AirSnapshot | null, levelLabel: string, plan: ReturnType<typeof planActions>) {
  return air === null ? null : buildCommunityMessage(air.locationLabel, levelLabel, allActions(plan));
}

export function BreatheWisePlanner() {
  const [cityId, setCityId] = useState<string>(DEFAULT_CITY_ID);
  const [coords, setCoords] = useState<Coords | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("live");
  const [demoId, setDemoId] = useState<DemoId>("severe");
  const [ctx, setCtx] = useState<HouseholdContext>(DEFAULT_CONTEXT);
  const [questionText, setQuestionText] = useState("");
  const [questionId, setQuestionId] = useState<QuestionId | null>(null);

  const liveAir = useLiveAir(mode === "live", airUrl(cityId, coords));
  const air = mode === "demo" ? DEMO_SCENARIOS[demoId].snapshot : liveAir.snapshot;
  const level = air === null ? null : aqiLevel(air.usAqi);
  const betterWindow = useMemo(() => (air === null ? null : findBetterWindow(air.hourly, air.usAqi)), [air]);
  const plan = useMemo(() => planActions(ctx, level, betterWindow), [ctx, level, betterWindow]);

  const source = requestSource(mode, demoId, cityId, coords);
  const ai = useAiAnswer(JSON.stringify([source, air?.sourceTimestamp ?? null, ctx, questionText]));
  const currentAi = ai.current;

  const shownPlan = useMemo(
    () => (currentAi?.status === "ok" ? applyAiRanking(plan, currentAi.ai) : plan),
    [plan, currentAi],
  );
  const whyForYou = useMemo(
    () => new Map(currentAi?.status === "ok" ? currentAi.ai.perAction.map((p) => [p.id, p.whyForYou]) : []),
    [currentAi],
  );

  function chooseCity(id: string) {
    setGeoError(null);
    if (id !== HERE_ID) {
      setCityId(id);
      return;
    }
    if (!("geolocation" in navigator)) {
      setGeoError("Location is not available in this browser. Choose a city instead.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point = parseCoords(position.coords.latitude, position.coords.longitude);
        if (point === null) {
          setGeoError("Your location is outside the supported area (India). Choose a city instead.");
          return;
        }
        setCoords(point);
        setCityId(HERE_ID);
      },
      () => setGeoError("Location permission was not granted. Choose a city instead."),
      { timeout: 10_000, maximumAge: 600_000 },
    );
  }

  const askView = toAskView(currentAi, () =>
    questionId !== null ? fallbackAnswer(questionId, ctx, betterWindow) : null,
  );
  const shareMessage = communityMessage(air, level === null ? "unavailable" : LEVEL_LABELS[level], plan);

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <header className="site-header">
        <a className="brand" href="/" aria-label="BreatheWise home">
          <BrandMark />
          <span>BreatheWise</span>
        </a>
        <div className="header-tools">
          <span className="challenge-label">Challenge 6 · Urban Air Quality Assistant</span>
          <ThemeToggle />
        </div>
      </header>
      <main className="app-shell" id="main" tabIndex={-1}>
        <section className="hero" aria-labelledby="hero-title">
          <p className="eyebrow">Today’s clean-air plan</p>
          <h1 id="hero-title">Small choices, clearer context</h1>
          <p>
            A household plan for a smoggy day: lower-exposure and lower-emission choices matched to your city and
            routine, with what each one changes.
          </p>
        </section>

        <ContextForm
          cityId={cityId}
          onCity={chooseCity}
          geoError={geoError}
          mode={mode}
          onMode={setMode}
          demoId={demoId}
          onDemo={setDemoId}
          ctx={ctx}
          onCtx={setCtx}
        />

        <section className="dashboard-grid" aria-label="Air context and trust">
          <AirCard
            air={air}
            loading={mode === "live" && liveAir.loading}
            error={mode === "live" ? liveAir.error : null}
            now={liveAir.now}
            betterWindow={betterWindow}
            onRefresh={liveAir.refresh}
            onUseDemo={() => setMode("demo")}
          />
          <article className="trust-card">
            <p className="eyebrow">Truth and safety contract</p>
            <h2>Never blur the data</h2>
            <ul>
              <li>Model forecasts and demo fixtures are labelled differently and never mixed up.</li>
              <li>Exposure and household-emissions effects are explained separately.</li>
              <li>This is general information, not medical advice. Official local alerts take precedence.</li>
            </ul>
          </article>
        </section>

        {air !== null ? (
          <PlanSection top={shownPlan.top} more={shownPlan.more} whyForYou={whyForYou} />
        ) : (
          <p className="section-intro" role="status">
            {placeholderText(mode, liveAir.loading)}
          </p>
        )}

        {shareMessage !== null ? <CommunityShare message={shareMessage} /> : null}
        <EmissionsEstimate />

        <AskPanel
          text={questionText}
          questionId={questionId}
          onQuestion={(text, id) => {
            setQuestionText(text);
            setQuestionId(id);
          }}
          canAsk={air !== null}
          onAsk={() => void ai.ask({ source, context: ctx, question: questionText })}
          view={askView}
        />
      </main>
      <footer className="site-footer">
        <p>
          Air-quality data: <a href="https://open-meteo.com/">Open-Meteo.com</a>, CAMS ENSEMBLE (CC BY 4.0). BreatheWise
          is not a medical tool; follow official local alerts.
        </p>
      </footer>
    </>
  );
}
