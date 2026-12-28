import type { BuiltInRuleEntries } from "@sushichan044/kg-core/lint";
import type { ExportSettings } from "@sushichan044/kg-viewer/export-dialog";

import { assertNever } from "./lib/assert-never";
import type { ManuscriptNotation, ManuscriptPreferences, PageLayout } from "./lib/storage";

export type ManuscriptState = Readonly<{
  preferences: ManuscriptPreferences;
  activeDiagnosticId: string | null;
}>;

export type ManuscriptAction =
  | Readonly<{ kind: "layout.replace"; layout: PageLayout }>
  | Readonly<{ kind: "grid-visibility.replace"; showGrid: boolean }>
  | Readonly<{ kind: "editor-visibility.replace"; editor: boolean }>
  | Readonly<{ kind: "spread.replace"; spread: boolean }>
  | Readonly<{
      kind: "start-page-side.replace";
      startPageSide: ManuscriptPreferences["startPageSide"];
    }>
  | Readonly<{ kind: "page-number-visibility.replace"; showPageNumber: boolean }>
  | Readonly<{ kind: "start-page-number.replace"; startPageNumber: number }>
  | Readonly<{ kind: "export-settings.replace"; settings: ExportSettings }>
  | Readonly<{ kind: "notation.replace"; notation: ManuscriptNotation }>
  | Readonly<{ kind: "rules.replace"; rules: BuiltInRuleEntries }>
  | Readonly<{ kind: "zoom.replace"; zoom: number; fit: boolean }>
  | Readonly<{ kind: "diagnostic.select"; id: string | null }>;

export function manuscriptReducer(
  state: ManuscriptState,
  action: ManuscriptAction,
): ManuscriptState {
  switch (action.kind) {
    case "layout.replace": {
      return {
        ...state,
        preferences: { ...state.preferences, ...action.layout },
        activeDiagnosticId: null,
      };
    }
    case "notation.replace": {
      return {
        ...state,
        preferences: { ...state.preferences, notation: action.notation },
        activeDiagnosticId: null,
      };
    }
    case "grid-visibility.replace": {
      return {
        ...state,
        preferences: { ...state.preferences, showGrid: action.showGrid },
      };
    }
    case "editor-visibility.replace": {
      return { ...state, preferences: { ...state.preferences, editor: action.editor } };
    }
    case "spread.replace": {
      return { ...state, preferences: { ...state.preferences, spread: action.spread } };
    }
    case "start-page-side.replace": {
      return {
        ...state,
        preferences: { ...state.preferences, startPageSide: action.startPageSide },
      };
    }
    case "page-number-visibility.replace": {
      return {
        ...state,
        preferences: { ...state.preferences, showPageNumber: action.showPageNumber },
      };
    }
    case "start-page-number.replace": {
      return {
        ...state,
        preferences: { ...state.preferences, startPageNumber: action.startPageNumber },
      };
    }
    case "export-settings.replace": {
      const { format, bleedMm } = action.settings;
      return { ...state, preferences: { ...state.preferences, exportFormat: format, bleedMm } };
    }
    case "rules.replace": {
      return { ...state, preferences: { ...state.preferences, rules: action.rules } };
    }
    case "zoom.replace": {
      return {
        ...state,
        preferences: { ...state.preferences, zoom: action.zoom, fit: action.fit },
      };
    }
    case "diagnostic.select": {
      return { ...state, activeDiagnosticId: action.id };
    }
    default: {
      return assertNever(action);
    }
  }
}
