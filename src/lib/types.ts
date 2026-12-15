export type Platform =
  | "instagram"
  | "instagram_trial"
  | "facebook"
  | "youtube"
  | "linkedin"
  | "tiktok"
  | "threads"
  | "portfolio_article";

export interface ArticleFaq {
  question: string;
  answer: string;
}

export interface ArticleDraft {
  title: string;
  slug: string;
  summary: string;
  content_markdown: string;
  faqs: ArticleFaq[];
  tags: string[];
}

export type OAuthProvider = "meta" | "youtube" | "linkedin" | "tiktok" | "threads";

export type PostType = "video" | "text" | "image";

export interface MediaItem {
  r2Key: string;
  url: string;
  fileName: string;
  fileSizeBytes?: number;
}

export type JobStatus =
  | "queued"
  | "processing"
  | "scheduled_native"
  | "published"
  | "sent_to_draft"
  | "failed";

export type TikTokMode = "DRAFT_INBOX" | "DIRECT_POST";
export type YouTubePrivacy = "public" | "private" | "unlisted";
export type LinkedInTargetType = "person" | "organization";
export type IgTrialStrategy = "MANUAL" | "SS_PERFORMANCE";

export interface AppSettings {
  id: number;
  default_ig_collab: string;
  tiktok_mode: TikTokMode;
  youtube_default_privacy: YouTubePrivacy;
  linkedin_target_type: LinkedInTargetType;
  linkedin_organization_urn: string;
  updated_at: string;
}

export interface OAuthTokenRow {
  provider: OAuthProvider;
  access_token_enc: string;
  refresh_token_enc: string | null;
  expires_at: string | null;
  account_name: string | null;
  metadata: Record<string, unknown>;
  updated_at: string;
}

export interface PostRow {
  id: string;
  post_type?: PostType;
  file_name: string;
  r2_key: string;
  video_url: string;
  file_size_bytes: number | null;
  duration_seconds: number | null;
  global_caption: string;
  scheduled_at: string;
  r2_deleted_at: string | null;
  article_draft: ArticleDraft | null;
  canonical_article_url: string | null;
  media_items?: MediaItem[];
  created_at: string;
}

export interface PlatformJobRow {
  id: string;
  post_id: string;
  platform: Platform;
  status: JobStatus;
  custom_title: string | null;
  custom_caption: string | null;
  ig_collab_username: string | null;
  ig_trial_strategy?: IgTrialStrategy | null;
  scheduled_at: string;
  external_id: string | null;
  external_url: string | null;
  error_message: string | null;
  locked_at: string | null;
  published_at: string | null;
  updated_at: string;
}

export interface PostWithJobs extends PostRow {
  platform_jobs: PlatformJobRow[];
}

export interface AutomationRule {
  id: string;
  name: string;
  platform: "instagram" | "facebook";
  trigger_type: "comment" | "dm";
  keywords: string[];
  reply_comment_text: string;
  dm_text: string;
  is_active: boolean;
  hit_count: number;
  created_at: string;
  updated_at: string;
}

export interface AutomationLog {
  id: string;
  rule_id: string | null;
  event_id: string | null;
  platform: string;
  trigger_type: string;
  sender_username: string | null;
  incoming_text: string | null;
  action_taken: string | null;
  status: "sent" | "failed";
  error_message: string | null;
  created_at: string;
}

export interface PublishInput {
  post: PostRow;
  job: PlatformJobRow;
  settings: AppSettings;
  caption: string;
  title: string;
}

export interface PublishResult {
  status: "scheduled_native" | "published" | "sent_to_draft";
  externalId?: string;
  externalUrl?: string;
}

export const ALL_PLATFORMS: Platform[] = [
  "instagram",
  "instagram_trial",
  "facebook",
  "youtube",
  "linkedin",
  "tiktok",
  "threads",
  "portfolio_article",
];

export const TEXT_PLATFORMS: Platform[] = ["linkedin", "threads"];

export const IMAGE_PLATFORMS: Platform[] = [
  "instagram",
  "facebook",
  "linkedin",
  "threads",
  "tiktok",
];

export const PLATFORM_LABELS: Record<Platform, string> = {
  instagram: "Instagram Reels",
  instagram_trial: "IG Trial Reels",
  facebook: "Facebook Reels",
  youtube: "YouTube Shorts",
  linkedin: "LinkedIn",
  tiktok: "TikTok",
  threads: "Threads",
  portfolio_article: "Artikel Portfolio",
};

export function getPlatformLabel(platform: Platform, postType?: PostType): string {
  if (postType === "image") {
    if (platform === "instagram") return "Instagram Feed";
    if (platform === "facebook") return "Facebook Photo";
    if (platform === "tiktok") return "TikTok Photo";
  }
  return PLATFORM_LABELS[platform];
}
