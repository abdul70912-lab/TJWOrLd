import React from 'react';
import { ArrowUpRight, Compass, Sparkles } from 'lucide-react';
import { AppSection, LanguageCode } from '../types/museum';
import { t } from '../lib/i18n';

interface MuseumScene2DProps {
  lang: LanguageCode;
  onSelectSection: (section: AppSection) => void;
  onSwitchTo3D?: () => void;
  webglSupported: boolean;
}

const WINGS: {
  section: AppSection;
  title: string;
  subtitle: string;
  image: string;
  accent: string;
}[] = [
  {
    section: 'my-museum',
    title: 'My Personal Vault',
    subtitle: 'Photos, videos, PDFs, documents, audio & APK archives',
    image: '/src/assets/images/memory_vault_relic_1796595980088.jpg',
    accent: 'text-cyan-300',
  },
  {
    section: 'history',
    title: 'History Museum',
    subtitle: 'Verified heritage timelines, documents & civic milestones',
    image: '/src/assets/images/history_archive_exhibit_1796595979539.jpg',
    accent: 'text-amber-300',
  },
  {
    section: 'village',
    title: 'My Village Pavilion',
    subtitle: 'Streets, landscapes, folk traditions & ancestral roots',
    image: '/src/assets/images/village_heritage_landscape_1796595979627.jpg',
    accent: 'text-violet-300',
  },
  {
    section: 'feed',
    title: 'Community & Friends',
    subtitle: 'Shared stories, public exhibitions & personal connections',
    image: '/src/assets/images/community_observatory_1796595980553.jpg',
    accent: 'text-cyan-200',
  },
];

export const MuseumScene2D: React.FC<MuseumScene2DProps> = ({
  lang,
  onSelectSection,
  onSwitchTo3D,
  webglSupported,
}) => {
  return (
    <div className="relative rounded-2xl overflow-hidden border border-slate-800/80 bg-[#090f24]">
      <div className="relative h-[420px] sm:h-[480px] w-full overflow-hidden">
        <img
          src="/src/assets/images/museum_grand_atrium_1796595978448.jpg"
          alt="The Memory Museum Grand Atrium"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#050816] via-[#050816]/55 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-6 sm:p-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs uppercase tracking-[0.2em] text-cyan-300 font-medium">
              2D Archival Exhibition Mode
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-semibold text-white text-balance leading-[1.08]">
              {t(lang, 'brand')}
            </h1>
            <p className="text-sm sm:text-base text-slate-300 max-w-xl">
              {t(lang, 'tagline')} Preserve personal artifacts, village heritage, historical records, and friendships inside a tranquil digital sanctuary.
            </p>
          </div>
          {webglSupported && onSwitchTo3D && (
            <button
              type="button"
              onClick={onSwitchTo3D}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-sm hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
            >
              <Compass className="w-4 h-4" />
              Enter 3D Atrium
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-slate-800/50 border-t border-slate-800/70">
        {WINGS.map((wing) => (
          <button
            key={wing.section}
            type="button"
            onClick={() => onSelectSection(wing.section)}
            className="group text-left bg-[#090f24] hover:bg-[#0e1635] transition-colors p-5 flex flex-col justify-between gap-4"
          >
            <div className="aspect-[4/3] w-full rounded-lg overflow-hidden bg-slate-900">
              <img
                src={wing.image}
                alt={wing.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className={`font-display text-xl font-semibold ${wing.accent}`}>
                  {wing.title}
                </h3>
                <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-cyan-300 transition-colors shrink-0" />
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">{wing.subtitle}</p>
            </div>
          </button>
        ))}
      </div>

      <div className="px-6 py-3 bg-[#060a1a] border-t border-slate-800/60 flex items-center justify-between text-xs text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          Optimized 2D exhibition view active
        </span>
        <button
          type="button"
          onClick={() => onSelectSection('incidents')}
          className="text-slate-300 hover:text-cyan-300 transition-colors"
        >
          Visit Incidents & Public-Interest Archive →
        </button>
      </div>
    </div>
  );
};
