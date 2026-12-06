import React, { useState } from "react";
import { Flame, ChevronDown, ChevronUp } from "lucide-react";
import GlassCard from "./ui/GlassCard";

const PILLARS = {
  Iron: { icon: "💪", label: "Iron" },
  Mind: { icon: "🧠", label: "Mind" },
  General: { icon: "📊", label: "General" },
};

/**
 * Sidebar — Analytics ledger, streak stats, and shadow streaks.
 * Desktop: sticky full sidebar.
 * Mobile: compact collapsible streak summary bar so habits stay front-and-center.
 */
export default function Sidebar({ stats }) {
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const masterCurrent = stats.statsMaster?.current ?? 0;
  const masterPrev = stats.statsMaster?.prev ?? 0;
  const masterBest = stats.statsMaster?.best ?? 0;

  return (
    <aside className={`sidebar ${mobileExpanded ? "sidebar--expanded" : ""}`}>
      {/* Desktop Brand */}
      <div className="brand sidebar-brand-desktop">
        <div className="brand-mark">
          <Flame size={18} color="#fff" />
        </div>
        <strong>StreakForge</strong>
      </div>

      {/* Mobile Compact Streak Summary Bar */}
      <button
        type="button"
        className="sidebar-mobile-toggle"
        onClick={() => setMobileExpanded((v) => !v)}
        aria-expanded={mobileExpanded}
        aria-label="Toggle streak ledger details"
      >
        <div className="sidebar-mobile-summary">
          <span className="sidebar-mobile-master">
            🔥 <strong>{masterCurrent}d</strong> Streak
          </span>
          <span className="sidebar-mobile-divider">·</span>
          <span className="sidebar-mobile-pb">🏆 PB {masterBest}</span>
          <span className="sidebar-mobile-pillars">
            💪 {stats.statsIron?.current ?? 0} · 🧠 {stats.statsMind?.current ?? 0} · 📊 {stats.statsGeneral?.current ?? 0}
          </span>
        </div>
        <span className="sidebar-mobile-chevron">
          {mobileExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </span>
      </button>

      {/* Ledger Body (always shown on desktop, collapsible on mobile) */}
      <div className="sidebar-ledger-body">
        <div className="section-label">The Ledger</div>
        <GlassCard className="stat-card large">
          <span className="stat-label">🔥 Master Streak</span>
          <span className="stat-value">{masterCurrent} Days</span>
        </GlassCard>

        <div className="stat-grid">
          <GlassCard className="stat-card">
            <span className="stat-label">📊 Prev</span>
            <span className="stat-value">{masterPrev}</span>
          </GlassCard>
          <GlassCard className="stat-card">
            <span className="stat-label">🏆 PB</span>
            <span className="stat-value">{masterBest}</span>
          </GlassCard>
        </div>

        {/* Shadow Streaks */}
        <div className="section-label" style={{ marginTop: "1.5rem" }}>Shadow Streaks</div>
        <div className="shadow-list">
          {Object.entries(PILLARS).map(([key, pillar]) => {
            const statKey = `stats${key}`;
            const value = stats[statKey]?.current ?? 0;
            return (
              <div className="shadow-row" key={key}>
                <span>{pillar.icon} {pillar.label}</span>
                <strong>{value}</strong>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
