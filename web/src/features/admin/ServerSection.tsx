"use client";

import { withBase } from "@/config/app-base";
import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlertIcon, RefreshIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import type { ServerStatus } from "@/server/api/admin";
import { bytes, clockSeconds, count, millis, percent, rate, uptime } from "./format";
import { levelsOf, type Level } from "./limits";
import { LevelTag, Meter, Panel, Stat } from "./ui";

/** How often the numbers are asked again while the tab is in view. */
export const REFRESH_MS = 15_000;

type Reading = { status: ServerStatus; at: Date };

/**
 * "Servidor": the numbers of /admin/server, asked again every 15 seconds while the tab is visible (and at once when it
 * comes back). If a refresh fails, the last reading stays with a notice, so a bad moment does not blank the screen.
 */
export function ServerSection({ initial }: { initial: ServerStatus }) {
  const [reading, setReading] = useState<Reading>({ status: initial, at: new Date(initial.at) });
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const response = await fetch(withBase("/api/admin/server"), { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const status = (await response.json()) as ServerStatus;
      setReading({ status, at: new Date() });
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [refresh]);

  const s = reading.status;
  const { shares, levels, overall } = levelsOf(s);
  const hostMemoryUsed = s.memory.hostTotalBytes - s.memory.hostFreeBytes;
  const diskUsed = s.disk.totalBytes - s.disk.freeBytes;
  const biggest = Math.max(...s.database.biggestTables.map((t) => t.bytes), 1);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="flex flex-wrap items-center gap-2 text-[13.5px] text-ink-muted">
          {overall === "ok" ? <span>Tudo dentro do esperado.</span> : <LevelTag level={overall} />}
          <span>
            Atualizado às <span className="num">{clockSeconds(reading.at)}</span>. Renova a cada 15 s com a aba aberta.
          </span>
        </p>
        <Button size="sm" icon={RefreshIcon} onClick={() => void refresh()} loading={busy}>
          Atualizar agora
        </Button>
      </div>

      {failed ? (
        <p role="alert" className="flex items-start gap-2 rounded-2xl bg-danger-soft px-4 py-3 text-[14px] text-danger">
          <CircleAlertIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Não foi possível atualizar agora. Os números abaixo são das {clockSeconds(reading.at)}.
        </p>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel id="adm-cpu" title="Processador" note={`${s.cpu.cores} ${s.cpu.cores === 1 ? "núcleo" : "núcleos"}`}>
          <div className="flex flex-col gap-4">
            <Meter label="Uso pela API" share={shares.cpuProcess} value={shares.cpuProcess === null ? "Sem dado" : percent(shares.cpuProcess)} level={levels.cpu} />
            <Meter label="Uso da máquina" share={shares.cpuHost} value={shares.cpuHost === null ? "Sem dado" : percent(shares.cpuHost)} level={levels.cpu} />
            <LevelLine level={levels.cpu} />
          </div>
        </Panel>

        <Panel id="adm-memory" title="Memória">
          <div className="flex flex-col gap-4">
            <Meter label="Da API (heap)" share={shares.heap} value={`${bytes(s.memory.heapUsedBytes)} de ${bytes(s.memory.heapMaxBytes)}`} level={levels.memory} />
            <Meter label="Da máquina" share={shares.hostMemory} value={`${bytes(hostMemoryUsed)} de ${bytes(s.memory.hostTotalBytes)}`} level={levels.memory} />
            <LevelLine level={levels.memory} />
          </div>
        </Panel>

        <Panel id="adm-disk" title="Disco">
          <div className="flex flex-col gap-4">
            <Meter label="Espaço usado" share={shares.disk} value={`${bytes(diskUsed)} de ${bytes(s.disk.totalBytes)}`} level={levels.disk} />
            <p className="text-[13.5px] text-ink-muted">
              Livre: <span className="num font-medium text-ink">{bytes(s.disk.freeBytes)}</span>
            </p>
            <LevelLine level={levels.disk} />
          </div>
        </Panel>

        <Panel id="adm-pool" title="Conexões com o banco" note={`Limite de ${count(s.pool.max)}`}>
          <div className="flex flex-col gap-4">
            <Meter label="Em uso" share={shares.pool} value={`${count(s.pool.active)} de ${count(s.pool.max)}`} level={levels.pool} />
            <dl className="grid grid-cols-3 gap-3">
              <Stat label="Ativas" value={count(s.pool.active)} className="px-3" />
              <Stat label="Ociosas" value={count(s.pool.idle)} className="px-3" />
              <Stat label="Esperando" value={count(s.pool.waiting)} className="px-3" />
            </dl>
            <LevelLine level={levels.pool} />
          </div>
        </Panel>

        <Panel id="adm-database" title="Banco de dados" note={<>Total: <span className="num font-semibold text-ink">{bytes(s.database.sizeBytes)}</span></>}>
          {s.database.biggestTables.length === 0 ? (
            <p className="text-[14px] text-ink-muted">Ainda não há tabelas com dados.</p>
          ) : (
            <>
              <h3 className="mb-2 text-[13px] font-medium text-ink-muted">Maiores tabelas</h3>
              <ul className="flex flex-col gap-2.5">
                {s.database.biggestTables.map((table) => (
                  <li key={table.name}>
                    <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
                      <span className="truncate font-mono text-ink">{table.name}</span>
                      <span className="num shrink-0 font-semibold text-ink">{bytes(table.bytes)}</span>
                    </div>
                    <div aria-hidden="true" className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                      <div className="h-full rounded-full bg-support" style={{ width: `${Math.max((table.bytes / biggest) * 100, 2)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>

        <Panel id="adm-requests" title="Requisições" note="Desde que a API ligou; o p95 olha os últimos 30 minutos">
          <dl className="grid grid-cols-2 gap-3">
            <Stat label="Total" value={count(s.requests.count)} />
            <Stat label="Tempo médio" value={millis(s.requests.meanMillis)} />
            <Stat label="p95" value={s.requests.p95Millis === null ? "Sem dado" : millis(s.requests.p95Millis)} hint={levels.latency === "ok" ? "95% respondem mais rápido que isso" : undefined} />
            <Stat label="Erros" value={`${count(s.requests.errors)} (${rate(s.requests.errorRate)})`} hint="Respostas 5xx ou falhas" />
          </dl>
          <div className="mt-3 flex flex-col items-start gap-2">
            {levels.latency !== "ok" ? <LevelLine level={levels.latency} text="O p95 está alto: parte das pessoas espera mais do que deveria." /> : null}
            {levels.errors !== "ok" ? <LevelLine level={levels.errors} text="A taxa de erros subiu. Vale olhar os logs da API." /> : null}
          </div>
        </Panel>
      </div>

      <Panel id="adm-about" title="No ar">
        <dl className="grid gap-3 sm:grid-cols-3">
          <Stat label="Tempo no ar" value={uptime(s.uptimeSeconds)} />
          <Stat label="Versão da API" value={s.version} className="[&_dd]:truncate [&_dd]:text-[20px]" />
          <Stat label="Java" value={s.javaVersion} className="[&_dd]:truncate [&_dd]:text-[20px]" />
        </dl>
        <p className="mt-4 text-[13px] text-ink-muted">O histórico e o custo da nuvem chegam com a fase de infraestrutura.</p>
      </Panel>
    </div>
  );
}

/** A reading near its limit says so in words under the bar. */
function LevelLine({ level, text }: { level: Level; text?: string }) {
  if (level === "ok") return null;
  return (
    <p className="flex flex-wrap items-center gap-2 text-[13.5px] text-ink">
      <LevelTag level={level} />
      {text ?? (level === "danger" ? "Passou de 90%. Hora de agir." : "Passou de 75%. Fique de olho.")}
    </p>
  );
}
