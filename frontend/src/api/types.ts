export type ProjectSummary = {
  id: string;
  slug: string;
  title: string;
  path: string;
  updated_at?: string;
};

export type ProjectConfig = {
  id: string;
  slug: string;
  title: string;
  author?: string;
  footnote_placement?: string;
  [key: string]: unknown;
};

export type LockInfo = {
  user_id: string;
  session_id: string;
  acquired_at: string;
  heartbeat_at: string;
};

export type TreeNode = {
  id: string;
  type: "manuscript" | "section" | "chapter" | "scene" | "trash";
  title: string;
  status?: string;
  path?: string;
  meta_path?: string;
  meta?: Record<string, unknown>;
  children?: TreeNode[];
};

export type ManuscriptTree = {
  project_slug: string;
  tree: TreeNode;
};

export type OpenProjectResult = {
  mode: "read_write" | "read_only";
  owned_by_caller: boolean;
  message: string;
  lock: LockInfo;
  /** Caller's session id (distinct from lock.session_id when read_only). */
  caller_session_id: string;
  tree: ManuscriptTree;
};

export type SceneMeta = {
  id: string;
  title: string;
  status: string;
  pov?: string | null;
  setting?: string | null;
  notes?: string;
  checkpoint_id?: string | null;
  token_count?: number;
  [key: string]: unknown;
};

export type SceneDocument = {
  id: string;
  title: string;
  html: string;
  body_html: string;
  meta: SceneMeta;
  html_path: string;
  meta_path: string;
  last_checkpoint_id?: string | null;
  recovery_steps: unknown[];
};

export type LoreCategory = "character" | "location" | "lore";

export type LoreRelationship = {
  target_id: string;
  relation: string;
};

export type LoreCard = {
  id: string;
  category: LoreCategory;
  slug: string;
  name: string;
  aliases: string[];
  role: string;
  include_in_glossary: boolean;
  glossary_blurb: string;
  attributes: Record<string, string>;
  relationships: LoreRelationship[];
  description: string;
  backstory: string;
  timeline_overrides?: unknown[];
  token_count: number;
  trashed?: boolean;
  deleted_at?: string;
  original_relpath?: string;
};

export type LoreContextHit = {
  card: LoreCard;
  depth: number;
  tokens: number;
};

export type LoreContextResult = {
  scene_id: string;
  max_depth: number;
  max_token_budget: number;
  tokens_used: number;
  hits: LoreContextHit[];
};

export type SpellcheckMiss = {
  word: string;
  suggestions: string[];
};

export type SpellcheckResult = {
  misspelled: SpellcheckMiss[];
};
