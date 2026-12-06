"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";

type Target = {
  id: string;
  name: string;
  nationality: string | null;
  position: string | null;
  club_name: string | null;
  age: number | null;
  salary: number | null;
  market_value: number | null;
  asking_price: number | null;
  fatigue: number | null;
  condition_percent: number | null;
  happiness: number | null;
  international_caps: number | null;
  international_goals: number | null;
  best_rating: string | null;
  best_potential_rating: string | null;
  status: string;
  notes: string | null;
  source_file: string | null;
  updated_at: string;
};

type ImportedTarget = Omit<Target, "id" | "status" | "notes" | "updated_at"> & {
  source_format: string;
  source_data: Record<string, string>;
};

const STATUSES = ["A observar", "Prioritário", "Em negociação", "Contratado", "Descartado"];

function normalizeHeader(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function parseCsv(text: string) {
  const firstLine = text.split(/\r?\n/, 1)[0] || "";
  const delimiter = (firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], value = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' && quoted && text[i + 1] === '"') { value += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (ch === delimiter && !quoted) { row.push(value.trim()); value = ""; }
    else if ((ch === "\n" || ch === "\r") && !quoted) {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(value.trim());
      if (row.some(Boolean)) rows.push(row);
      row = []; value = "";
    } else value += ch;
  }
  row.push(value.trim());
  if (row.some(Boolean)) rows.push(row);
  const headers = (rows.shift() || []).map(normalizeHeader);
  return rows.map(values => Object.fromEntries(headers.map((header, i) => [header, values[i] || ""])));
}

function numberValue(value: unknown): number | null {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  let raw = String(value).replace(/[%\s\u00a0\u202f]/g, "");
  if (raw.includes(",") && raw.includes(".")) raw = raw.replace(/\./g, "").replace(",", ".");
  else if (raw.includes(",")) raw = raw.replace(",", ".");
  raw = raw.replace(/[^0-9.-]/g, "");
  const result = Number(raw);
  return Number.isFinite(result) ? result : null;
}

function readGenieRow(row: Record<string, string>, fileName: string): ImportedTarget | null {
  const get = (...keys: string[]) => keys.map(key => row[key]).find(value => value !== undefined && value.trim() !== "") || "";
  const name = get("nome", "name", "player", "jogador").trim();
  if (!name) return null;
  const n = (...keys: string[]) => numberValue(get(...keys));
  return {
    name,
    nationality: get("pais", "nacionalidade", "nationality") || null,
    position: get("posicao", "positions", "position") || null,
    club_name: get("clube", "club", "club_name") || null,
    age: n("idade", "age"),
    fatigue: n("cansaco", "fatigue"),
    condition_percent: n("condicao", "condition"),
    happiness: n("nivel_de_contentamento", "contentment", "happiness"),
    international_caps: n("internacionalizacoes", "caps", "international_caps"),
    international_goals: n("gols_internacionais", "golos_internacionais", "international_goals"),
    salary: n("salario", "salary", "wage"),
    market_value: n("valor", "market_value", "value"),
    asking_price: n("valor_venda", "asking_price", "sale_value"),
    best_rating: get("melhor_classificacao", "best_rating") || null,
    best_potential_rating: get("melhor_classificacao_potencial", "best_potential_rating") || null,
    source_file: fileName,
    source_format: "genie-scout-csv",
    source_data: row
  } as ImportedTarget;
}

function identity(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function numberLabel(value: number | null | undefined) {
  return value === null || value === undefined ? "—" : new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 0 }).format(value);
}

function percentLabel(value: number | null | undefined) {
  return value === null || value === undefined ? "—" : `${numberLabel(value)}%`;
}

export default function TransferTargets({ db, career, session, onAddToSquad }: { db: any; career: any; session: any; onAddToSquad: (target: Target) => Promise<void> }) {
  const [targets, setTargets] = useState<Target[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("Todos");
  const [pending, setPending] = useState<{ fileName: string; rows: ImportedTarget[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function loadTargets() {
    if (!db || !career?.id || !session?.user?.id) return;
    setLoading(true);
    const result = await db.from("transfer_targets").select("*").eq("career_id", career.id).eq("owner_id", session.user.id).order("updated_at", { ascending: false });
    if (result.error) setError("Não foi possível carregar os alvos: " + result.error.message);
    else setTargets(result.data || []);
    setLoading(false);
  }

  useEffect(() => { void loadTargets(); }, [career?.id, session?.user?.id]);

  const filtered = useMemo(() => targets.filter(target =>
    (statusFilter === "Todos" || target.status === statusFilter) &&
    [target.name, target.nationality, target.position, target.club_name].join(" ").toLowerCase().includes(search.toLowerCase())
  ), [targets, statusFilter, search]);

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(""); setNotice("");
    try {
      const buffer = await file.arrayBuffer();
      let text: string;
      try { text = new TextDecoder("utf-8", { fatal: true }).decode(buffer); }
      catch { text = new TextDecoder("windows-1252").decode(buffer); }
      const parsed = parseCsv(text.replace(/^\uFEFF/, ""));
      const rows = parsed.map(row => readGenieRow(row, file.name)).filter((row): row is ImportedTarget => Boolean(row));
      if (!rows.length) throw new Error("Não encontrei jogadores. Confirma que exportaste a shortlist do Genie Scout em CSV.");
      if (!parsed.some(row => "nome" in row || "name" in row || "player" in row)) {
        throw new Error("O CSV não tem a coluna Nome esperada na exportação do Genie Scout.");
      }
      setPending({ fileName: file.name, rows });
    } catch (reason: any) {
      setError(reason?.message || "Não foi possível ler o CSV.");
    }
  }

  function matchTarget(row: ImportedTarget, pool: Target[]) {
    const sameName = pool.filter(item => identity(item.name) === identity(row.name));
    if (sameName.length === 1) return sameName[0];
    const exact = sameName.find(item =>
      identity(item.club_name || "") === identity(row.club_name || "") &&
      (item.age ?? null) === (row.age ?? null)
    );
    return exact || null;
  }

  async function importTargets() {
    if (!pending || !career?.id || !session?.user?.id) return;
    setSaving(true); setError(""); setNotice("");
    try {
      let created = 0, updated = 0;
      const pool = [...targets];
      for (const row of pending.rows) {
        const existing = matchTarget(row, pool);
        const payload = {
          owner_id: session.user.id,
          career_id: career.id,
          name: row.name,
          nationality: row.nationality,
          position: row.position,
          club_name: row.club_name,
          age: row.age,
          salary: row.salary,
          market_value: row.market_value,
          asking_price: row.asking_price,
          fatigue: row.fatigue,
          condition_percent: row.condition_percent,
          happiness: row.happiness,
          international_caps: row.international_caps,
          international_goals: row.international_goals,
          best_rating: row.best_rating,
          best_potential_rating: row.best_potential_rating,
          source_format: row.source_format,
          source_file: row.source_file,
          source_data: row.source_data,
          updated_at: new Date().toISOString()
        };
        if (existing) {
          const result = await db.from("transfer_targets").update(payload).eq("id", existing.id).eq("owner_id", session.user.id);
          if (result.error) throw result.error;
          updated++;
        } else {
          const result = await db.from("transfer_targets").insert({ ...payload, status: "A observar" }).select("*").single();
          if (result.error) throw result.error;
          pool.push(result.data as Target);
          created++;
        }
      }
      const log = await db.from("import_jobs").insert({
        owner_id: session.user.id,
        career_id: career.id,
        source_format: "genie-scout-csv",
        file_name: pending.fileName,
        status: "completed",
        records_total: pending.rows.length,
        records_created: created,
        records_updated: updated,
        records_skipped: pending.rows.length - created - updated,
        report: { source: "Genie Scout", created, updated },
        completed_at: new Date().toISOString()
      });
      setPending(null);
      setNotice(log.error
        ? `Importação concluída: ${created} novos alvos e ${updated} actualizados. O histórico desta importação não foi registado.`
        : `Importação concluída: ${created} novos alvos e ${updated} actualizados. Podes agora adicionar individualmente os alvos ao Plantel.`);
      await loadTargets();
    } catch (reason: any) {
      setError(reason?.message || "Não foi possível guardar os alvos importados.");
    } finally { setSaving(false); }
  }

  async function updateStatus(target: Target, status: string) {
    const result = await db.from("transfer_targets").update({ status, updated_at: new Date().toISOString() }).eq("id", target.id).eq("owner_id", session.user.id);
    if (result.error) setError("Não foi possível atualizar o estado: " + result.error.message);
    else setTargets(current => current.map(item => item.id === target.id ? { ...item, status } : item));
  }

  async function addToSquad(target: Target) {
    setPromotingId(target.id); setError(""); setNotice("");
    try {
      await onAddToSquad(target);
      setNotice(target.name + " foi enviado para o Plantel com o estado «Contratar».");
    } catch (reason: any) {
      setError(reason?.message || "Não foi possível adicionar o jogador ao Plantel.");
    } finally { setPromotingId(null); }
  }

  async function removeTarget(target: Target) {
    if (!window.confirm(`Retirar ${target.name} dos alvos de transferência?`)) return;
    const result = await db.from("transfer_targets").delete().eq("id", target.id).eq("owner_id", session.user.id);
    if (result.error) setError("Não foi possível retirar o alvo: " + result.error.message);
    else setTargets(current => current.filter(item => item.id !== target.id));
  }

  function toggleSelected(id: string) {
    setSelectedIds(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
  }

  function toggleAllVisible(checked: boolean) {
    const visibleIds = filtered.map(target => target.id);
    setSelectedIds(current => checked ? Array.from(new Set([...current, ...visibleIds])) : current.filter(id => !visibleIds.includes(id)));
  }

  async function deleteSelected() {
    const ids = filtered.filter(target => selectedIds.includes(target.id)).map(target => target.id);
    if (!ids.length || !window.confirm(`Apagar ${ids.length} alvos seleccionados? Esta acção não pode ser anulada.`)) return;
    setBulkBusy(true); setError(""); setNotice("");
    const result = await db.from("transfer_targets").delete().in("id", ids).eq("owner_id", session.user.id).eq("career_id", career.id);
    if (result.error) setError("Não foi possível apagar os alvos seleccionados: " + result.error.message);
    else {
      setTargets(current => current.filter(target => !ids.includes(target.id)));
      setSelectedIds(current => current.filter(id => !ids.includes(id)));
      setNotice(`${ids.length} alvos apagados.`);
    }
    setBulkBusy(false);
  }

  async function addSelectedToSquad() {
    const chosen = filtered.filter(target => selectedIds.includes(target.id));
    if (!chosen.length) return;
    setBulkBusy(true); setError(""); setNotice("");
    const failed: string[] = [];
    for (const target of chosen) {
      try { await onAddToSquad(target); } catch { failed.push(target.name); }
    }
    setBulkBusy(false);
    setSelectedIds(current => current.filter(id => !chosen.some(target => target.id === id)));
    setNotice(failed.length ? `${chosen.length - failed.length} jogadores adicionados ao Plantel. Falharam: ${failed.join(", ")}.` : `${chosen.length} jogadores adicionados ao Plantel com o estado «Contratar».`);
    if (failed.length) setError("Alguns jogadores não foram adicionados. Podes tentar novamente individualmente.");
  }

  async function updateSelectedStatus(status: string) {
    const ids = filtered.filter(target => selectedIds.includes(target.id)).map(target => target.id);
    if (!ids.length) return;
    setBulkBusy(true); setError(""); setNotice("");
    const result = await db.from("transfer_targets").update({ status, updated_at: new Date().toISOString() }).in("id", ids).eq("owner_id", session.user.id).eq("career_id", career.id);
    if (result.error) setError("Não foi possível alterar os estados: " + result.error.message);
    else {
      setTargets(current => current.map(target => ids.includes(target.id) ? { ...target, status } : target));
      setNotice(`Estado «${status}» aplicado a ${ids.length} alvos.`);
    }
    setBulkBusy(false);
  }

  const visibleSelectedCount = filtered.filter(target => selectedIds.includes(target.id)).length;
  const previewExisting = pending ? pending.rows.filter(row => matchTarget(row, targets)).length : 0;
  const activeCount = targets.filter(target => !["Contratado", "Descartado"].includes(target.status)).length;
  const priorityCount = targets.filter(target => target.status === "Prioritário" || target.status === "Em negociação").length;

  return <section className="career-module">
    <div className="stat-grid kpi-grid">
      <div className="kpi"><span>ALVOS ACTIVOS</span><strong>{activeCount}</strong></div>
      <div className="kpi"><span>PRIORITÁRIOS / NEGOCIAÇÃO</span><strong>{priorityCount}</strong></div>
      <div className="kpi"><span>TOTAL DE ALVOS</span><strong>{targets.length}</strong></div>
    </div>
    <div className="panel cm-panel">
      <div className="panel-heading">
        <div><p className="eyebrow">MERCADO · GENIE SCOUT</p><h2>Alvos de transferência</h2><p className="module-description">Shortlists importadas sem alterar o plantel ou os dados históricos da carreira.</p></div>
        <div className="panel-actions">
          <button type="button" className="outline-btn" onClick={() => fileRef.current?.click()}>↑ Importar CSV do Genie Scout</button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={readFile}/>
        </div>
      </div>
      {error && <p className="alert error">{error}</p>}
      {notice && <p className="alert success">{notice}</p>}
      <div className="filters">
        <input placeholder="Pesquisar alvo, clube ou posição..." value={search} onChange={event => setSearch(event.target.value)}/>
        <select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option>Todos</option>{STATUSES.map(status => <option key={status}>{status}</option>)}</select>
      </div>
      {filtered.length > 0 && <div className="panel-actions" style={{ justifyContent: "space-between", flexWrap: "wrap", margin: "12px 0" }}>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <input type="checkbox" checked={filtered.length > 0 && visibleSelectedCount === filtered.length} onChange={event => toggleAllVisible(event.target.checked)} />
          Seleccionar todos os visíveis
        </label>
        <span className="module-description">{visibleSelectedCount} seleccionados</span>
        {visibleSelectedCount > 0 && <>
          <select aria-label="Alterar estado dos seleccionados" defaultValue="" disabled={bulkBusy} onChange={event => { if (event.target.value) void updateSelectedStatus(event.target.value); event.target.value = ""; }}>
            <option value="">Alterar estado...</option>{STATUSES.map(status => <option key={status} value={status}>{status}</option>)}
          </select>
          <button type="button" className="outline-btn" disabled={bulkBusy} onClick={() => void addSelectedToSquad()}>{bulkBusy ? "A processar..." : "Adicionar seleccionados ao Plantel"}</button>
          <button type="button" className="row-btn" disabled={bulkBusy} onClick={() => void deleteSelected()}>Apagar seleccionados</button>
        </>}
      </div>}
      {loading ? <div className="empty">A carregar alvos de transferência...</div> : filtered.length === 0 ? <div className="empty">Ainda não tens alvos. Importa a shortlist CSV do Genie Scout para começar.</div> :
        <div className="table-wrap"><table><thead><tr><th>SELECÇÃO</th><th>JOGADOR</th><th>POSIÇÃO</th><th>IDADE</th><th>CLUBE</th><th>VALOR</th><th>VALOR VENDA</th><th>SALÁRIO</th><th>CANSAÇO</th><th>CONDIÇÃO</th><th>CONTENTAMENTO</th><th>INTL.</th><th>GOLS INTL.</th><th>MELHOR CLASSIFICAÇÃO</th><th>POTENCIAL</th><th>ESTADO</th><th>PLANTEL</th><th></th></tr></thead><tbody>
          {filtered.map(target => <tr key={target.id}>
            <td><input type="checkbox" aria-label={`Seleccionar ${target.name}`} checked={selectedIds.includes(target.id)} onChange={() => toggleSelected(target.id)} /></td>
            <td><div className="player-cell"><span className="avatar">{target.name.split(/\s+/).map(part => part[0]).slice(0, 2).join("").toUpperCase()}</span><div><strong>{target.name}</strong><small>{target.nationality || "—"}{target.club_name ? " · " + target.club_name : ""}</small></div></div></td>
            <td>{target.position || "—"}</td><td>{target.age ?? "—"}</td><td>{target.club_name || "—"}</td>
            <td>{numberLabel(target.market_value)}</td><td>{numberLabel(target.asking_price)}</td><td>{numberLabel(target.salary)}</td><td>{numberLabel(target.fatigue)}</td><td>{percentLabel(target.condition_percent)}</td><td>{numberLabel(target.happiness)}</td><td>{numberLabel(target.international_caps)}</td><td>{numberLabel(target.international_goals)}</td>
            <td>{target.best_rating || "—"}</td><td>{target.best_potential_rating || "—"}</td>
            <td><select className="status-select" value={target.status} onChange={event => void updateStatus(target, event.target.value)}>{STATUSES.map(status => <option key={status}>{status}</option>)}</select></td>
            <td><button type="button" className="outline-btn" disabled={promotingId === target.id} onClick={() => void addToSquad(target)}>{promotingId === target.id ? "A adicionar..." : "Adicionar ao Plantel"}</button></td>
            <td><button type="button" className="row-btn" onClick={() => void removeTarget(target)}>×</button></td>
          </tr>)}
        </tbody></table></div>}
      <div className="table-foot"><span>{filtered.length} de {targets.length} alvos</span><span>Dados independentes do plantel</span></div>
    </div>
    {pending && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !saving) setPending(null); }}>
      <div className="player-modal">
        <div className="modal-head"><div><p className="eyebrow">IMPORTAR SHORTLIST · GENIE SCOUT</p><h2>{pending.fileName}</h2></div><button type="button" className="close-btn" disabled={saving} onClick={() => setPending(null)}>×</button></div>
        <p className="module-description"><b>{pending.rows.length}</b> jogadores lidos · <b>{pending.rows.length - previewExisting}</b> novos · <b>{previewExisting}</b> já existentes (serão actualizados).</p>
        <p className="module-description">A importação actualiza os dados da shortlist e preserva o estado e as notas que já definiste. Não altera jogadores, CA/PA, plantel, jogos ou histórico.</p>
        <div className="table-wrap"><table><thead><tr><th>JOGADOR</th><th>POSIÇÃO</th><th>IDADE</th><th>CLUBE</th><th>VALOR</th><th>POTENCIAL GENIE</th></tr></thead><tbody>{pending.rows.slice(0, 8).map((row, index) => <tr key={index}><td>{row.name}</td><td>{row.position || "—"}</td><td>{row.age ?? "—"}</td><td>{row.club_name || "—"}</td><td>{numberLabel(row.market_value)}</td><td>{row.best_potential_rating || "—"}</td></tr>)}</tbody></table></div>
        {pending.rows.length > 8 && <p className="module-description">A mostrar os primeiros 8 de {pending.rows.length} jogadores.</p>}
        <div className="modal-actions"><button type="button" className="outline-btn" disabled={saving} onClick={() => setPending(null)}>Cancelar</button><button type="button" className="primary-btn" disabled={saving} onClick={() => void importTargets()}>{saving ? "A importar..." : "Confirmar importação"}</button></div>
      </div>
    </div>}
  </section>;
}
