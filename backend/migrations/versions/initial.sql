CREATE TABLE users (
 id text PRIMARY KEY, email text UNIQUE NOT NULL, password_hash text NOT NULL,
 display_name text NOT NULL, role text NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','disabled')),
 onboarding_completed boolean NOT NULL DEFAULT false, created_at text NOT NULL
);
CREATE TABLE user_settings (id text PRIMARY KEY REFERENCES users ON DELETE CASCADE, payload text NOT NULL);
CREATE TABLE refresh_tokens (
 id text PRIMARY KEY, user_id text NOT NULL REFERENCES users ON DELETE CASCADE,
 family text NOT NULL, access_hash text UNIQUE NOT NULL, report_hash text UNIQUE NOT NULL, access_until text NOT NULL,
 expires_at text NOT NULL, revoked boolean NOT NULL DEFAULT false
);
CREATE INDEX families ON refresh_tokens(family);
CREATE TABLE audit_log(id text PRIMARY KEY,user_id text REFERENCES users ON DELETE SET NULL,
 action text NOT NULL,target text,ts text NOT NULL,data text NOT NULL);
CREATE TABLE requests(user_id text REFERENCES users ON DELETE CASCADE,token text,
 fingerprint text NOT NULL,result text NOT NULL,expires_at text NOT NULL,PRIMARY KEY(user_id,token));
CREATE TABLE model_versions(
 id text PRIMARY KEY, version text UNIQUE NOT NULL, manifest text NOT NULL,
 status text NOT NULL CHECK(status IN ('active','candidate','retired')), activated_at text, overridden boolean DEFAULT false
);
CREATE UNIQUE INDEX one_active ON model_versions(status) WHERE status='active';
CREATE TABLE model_evaluations(id text PRIMARY KEY,model_id text NOT NULL REFERENCES model_versions,
 evaluated_at text NOT NULL,metrics text NOT NULL, provenance text NOT NULL);
CREATE TABLE videos(
 id text PRIMARY KEY,user_id text NOT NULL REFERENCES users ON DELETE CASCADE,
 source text NOT NULL, youtube_video_id text, title text, channel_title text,thumbnail_url text,published_at text,
 archived boolean DEFAULT false,added_at text NOT NULL, latest_completed_run_id text,expires_at text,
 UNIQUE(user_id,id),
 CHECK((source='youtube' AND youtube_video_id IS NOT NULL AND length(youtube_video_id)=11) OR
 (source='csv_dataset' AND youtube_video_id IS NULL AND title IS NOT NULL))
);
CREATE UNIQUE INDEX canonical ON videos(user_id,youtube_video_id) WHERE source='youtube';
CREATE TABLE imports(id text PRIMARY KEY,user_id text NOT NULL REFERENCES users ON DELETE CASCADE,
 title text,video_id text REFERENCES videos ON DELETE CASCADE,fingerprint text NOT NULL,
 payload bytea,mapping text,run_id text,expires_at text NOT NULL,UNIQUE(user_id,fingerprint));
CREATE TABLE analysis_runs(
 id text PRIMARY KEY,user_id text NOT NULL, video_id text NOT NULL,
 model_version text REFERENCES model_versions(version), kind text NOT NULL,status text NOT NULL,
 requested_at text NOT NULL,started_at text,finished_at text,resume_after text,error_code text,
 settings text NOT NULL,warnings text DEFAULT '[]',collected integer DEFAULT 0,scored integer DEFAULT 0,
 reported_total integer,checkpoint text DEFAULT '{}',summary text,trend text,request_id text,
 UNIQUE(id,model_version),UNIQUE(video_id,id),
 FOREIGN KEY(user_id,video_id) REFERENCES videos(user_id,id) ON DELETE CASCADE
);
ALTER TABLE videos ADD CONSTRAINT latest FOREIGN KEY(id,latest_completed_run_id) REFERENCES analysis_runs(video_id,id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX history ON analysis_runs(user_id,requested_at);
CREATE UNIQUE INDEX in_flight ON analysis_runs(video_id) WHERE status IN ('queued','collecting','analyzing','aggregating','paused_quota');
CREATE TABLE run_events(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,run_id text REFERENCES analysis_runs ON DELETE CASCADE,
 ts text,level text,stage text,code text,message text,request_id text);
CREATE INDEX timeline ON run_events(run_id,id);
CREATE TABLE comments(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,video_id text NOT NULL REFERENCES videos ON DELETE CASCADE,
 external_id text NOT NULL,body text NOT NULL,published_at text,like_count integer,reply_count integer,
 UNIQUE(video_id,external_id));
CREATE INDEX published ON comments(video_id,published_at);
CREATE INDEX due_videos ON videos(expires_at);
CREATE TABLE members(run_id text REFERENCES analysis_runs ON DELETE CASCADE,comment_id bigint REFERENCES comments ON DELETE CASCADE,
 PRIMARY KEY(run_id,comment_id));
CREATE TABLE predictions(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,run_id text NOT NULL,comment_id bigint NOT NULL,
 model_version text NOT NULL, status text NOT NULL,label text,confidence double precision,probabilities text,language text,
 UNIQUE(run_id,comment_id),FOREIGN KEY(run_id,comment_id) REFERENCES members ON DELETE CASCADE,
 FOREIGN KEY(run_id,model_version) REFERENCES analysis_runs(id,model_version) ON DELETE CASCADE,
 CHECK((status='scored' AND label IS NOT NULL AND label IN ('positive','neutral','negative') AND confidence IS NOT NULL AND confidence BETWEEN 0 AND 1 AND probabilities IS NOT NULL)
 OR (status IN ('unsupported_language','unscorable_empty','error') AND label IS NULL AND confidence IS NULL AND probabilities IS NULL)));
CREATE INDEX by_label ON predictions(run_id,label,confidence);
CREATE TABLE feedback(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,created_at text NOT NULL,user_id text NOT NULL REFERENCES users ON DELETE CASCADE,
 prediction_id bigint UNIQUE REFERENCES predictions ON DELETE CASCADE,suggested_label text,note text,status text);
CREATE TABLE prediction_cache(video_id text REFERENCES videos ON DELETE CASCADE,model_version text REFERENCES model_versions(version),
 hash text,result text,expires_at text,PRIMARY KEY(video_id,model_version,hash));
CREATE TABLE tasks(id text PRIMARY KEY,user_id text NOT NULL REFERENCES users ON DELETE CASCADE,
 run_id text REFERENCES analysis_runs ON DELETE CASCADE,queue text NOT NULL,kind text NOT NULL,status text NOT NULL,
 params text NOT NULL,result text,content bytea,created_at text NOT NULL,expires_at text,
 heartbeat text,lease text,attempts integer DEFAULT 0,available text,error_code text);
CREATE INDEX pending ON tasks(status,available,heartbeat);
CREATE INDEX task_owner ON tasks(user_id,kind);
CREATE TABLE youtube_quota_usage(day text,owner text,units integer NOT NULL,PRIMARY KEY(day,owner));
CREATE INDEX cache_expiry ON prediction_cache(expires_at);
CREATE INDEX token_expiry ON refresh_tokens(expires_at);
CREATE INDEX request_expiry ON requests(expires_at);
