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
