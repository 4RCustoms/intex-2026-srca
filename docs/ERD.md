# Database ERD

Every table, column and relationship in the SR&C PostgreSQL database: 35 tables and 43 foreign keys. It was generated from the migrated schema by `tools/export-erd.js`, so it matches `db/migrations` exactly.

How to read it:
- **PK** primary key, **FK** foreign key, **UK** unique. A column marked "optional" may be empty; every other column is required.
- `||--o{` one row on the left has zero or more rows on the right. `|o` on the left means the link is optional (the foreign key may be empty). `o|` on the right means one-to-one.
- The label on each line is the foreign key column.

To update it after a migration: `npm run migrate`, then `node tools/export-erd.js`, and commit `docs/ERD.md`.

```mermaid
erDiagram
  cms_categories {
    integer category_id PK
    varchar_80 slug UK
    varchar_80 name
  }
  cms_entries {
    integer entry_id PK
    cms_entry_type type
    varchar_120 slug
    varchar_160 title
    cms_entry_status status
    jsonb draft_blocks
    jsonb published_blocks "optional"
    varchar_70 seo_title "optional"
    varchar_170 meta_description "optional"
    integer social_media_id "optional"
    boolean noindex
    varchar_300 excerpt "optional"
    integer featured_media_id "optional"
    integer author_staff_id FK "optional"
    timestamptz published_at "optional"
    timestamptz created_at
    timestamptz updated_at
    jsonb published_meta "optional"
    boolean show_in_header
    boolean show_in_footer
  }
  cms_entry_categories {
    integer entry_id PK, FK
    integer category_id PK, FK
  }
  cms_media {
    integer media_id PK
    text storage
    varchar_200 base_key
    varchar_200 original_name "optional"
    integer width
    integer height
    jsonb widths
    varchar_200 alt_text
    boolean shows_people
    integer uploaded_by FK "optional"
    timestamptz created_at
    boolean in_use
    boolean keep_where_used
    varchar_10 kind
    bigint bytes "optional"
    numeric duration_seconds "optional"
  }
  cms_revisions {
    integer revision_id PK
    integer entry_id FK
    jsonb snapshot
    varchar_160 note "optional"
    integer created_by FK "optional"
    timestamptz created_at
  }
  contacts {
    integer contact_id PK
    varchar_254 email UK
    varchar_120 full_name
    varchar_40 phone "optional"
    varchar_160 organization "optional"
    varchar_60 country
    varchar_60 state_region "optional"
    boolean newsletter_opt_in
    timestamptz created_at
  }
  data_changes {
    integer change_id PK
    varchar_60 table_name
    varchar_80 row_key
    text action
    varchar_60 column_name "optional"
    text old_value "optional"
    text new_value "optional"
    integer staff_user_id FK
    timestamptz changed_at
  }
  donations {
    integer donation_id PK
    date received_on
    numeric amount_usd
    text source_type
    integer pillar_id FK "optional"
    boolean is_sample
    timestamptz created_at
  }
  email_log {
    integer email_log_id PK
    varchar_254 to_address
    varchar_40 kind
    varchar_200 subject
    integer inquiry_id FK "optional"
    text status
    varchar_200 reason "optional"
    timestamptz created_at
  }
  entry_materials {
    uuid material_id PK
    uuid entry_id FK
    varchar_120 item
    numeric quantity
    numeric unit_price
  }
  entry_people {
    uuid entry_id PK, FK
    uuid person_id PK, FK
  }
  entry_wages {
    uuid wage_id PK
    uuid entry_id FK
    uuid worker_id FK
    numeric hours
    numeric amount
  }
  field_entries {
    uuid entry_id PK
    integer project_id FK
    text entry_type
    date entry_date
    integer people_served "optional"
    integer employees "optional"
    integer hours_worked "optional"
    numeric monthly_revenue "optional"
    numeric latitude "optional"
    numeric longitude "optional"
    text note "optional"
    text review_status
    timestamptz created_at
    numeric monthly_costs "optional"
    integer students_enrolled "optional"
    numeric tuition_paid "optional"
    varchar_120 story_title "optional"
    integer recorded_by FK "optional"
    timestamptz recorded_at "optional"
    text record_type "optional"
    uuid parent_entry_id FK "optional"
    integer sent_by FK "optional"
    text visit_status "optional"
    date business_month "optional"
    text served_mode "optional"
    text activity_kind "optional"
    text spending_type "optional"
    numeric amount "optional"
    text extra_note "optional"
    varchar_200 place_text "optional"
  }
  field_entry_corrections {
    uuid correction_id PK
    uuid entry_id FK
    integer sent_by FK
    jsonb fields
    text status
    timestamptz created_at
    integer decided_by FK "optional"
    timestamptz decided_at "optional"
  }
  field_photos {
    uuid photo_id PK
    uuid entry_id FK
    bytea bytes
    integer width
    integer height
    integer size_bytes
    boolean shows_people
    integer uploaded_by FK
    timestamptz created_at
    text kind
  }
  field_sessions {
    integer field_session_id PK
    varchar_64 token_hash UK
    integer staff_user_id FK
    timestamptz created_at
    timestamptz expires_at
    timestamptz revoked_at "optional"
    text device_label "optional"
    timestamptz last_used_at "optional"
  }
  inquiries {
    integer inquiry_id PK
    integer contact_id FK
    text inquiry_type
    varchar_40 giving_range "optional"
    varchar_160 university_program "optional"
    text message
    boolean consent_to_contact
    varchar_200 source_page
    text status
    timestamptz created_at
    integer owner_user_id FK "optional"
    timestamptz archived_at "optional"
    integer archived_by_user_id FK "optional"
    jsonb submitted_details "optional"
  }
  inquiry_additional_contacts {
    integer additional_contact_id PK
    integer inquiry_id FK
    varchar_120 full_name
    varchar_254 email "optional"
    varchar_40 phone "optional"
    varchar_160 organization "optional"
    varchar_120 contact_role "optional"
    timestamptz created_at
    timestamptz archived_at "optional"
    integer archived_by_user_id FK "optional"
  }
  inquiry_notes {
    integer inquiry_note_id PK
    integer inquiry_id FK
    integer author_user_id FK
    text body
    timestamptz created_at
    timestamptz archived_at "optional"
    integer archived_by_user_id FK "optional"
  }
  inquiry_pillars {
    integer inquiry_id PK, FK
    integer pillar_id PK, FK
  }
  inquiry_support_types {
    integer inquiry_id PK, FK
    text support_type PK
  }
  media_consent_events {
    integer media_consent_event_id PK
    text target_type
    varchar_120 target_key
    text event_type
    varchar_120 consent_given_by "optional"
    date consent_recorded_at "optional"
    boolean includes_children
    varchar_120 guardian_name "optional"
    date guardian_consent_recorded_at "optional"
    integer changed_by FK
    timestamptz created_at
  }
  online_gifts {
    integer online_gift_id PK
    varchar_80 stripe_ref UK
    varchar_80 stripe_session_id "optional"
    varchar_80 stripe_subscription_id "optional"
    text frequency
    integer amount_cents
    varchar_3 currency
    varchar_30 payment_method "optional"
    varchar_120 donor_name "optional"
    varchar_254 donor_email "optional"
    integer contact_id FK "optional"
    boolean livemode
    timestamptz created_at
  }
  people {
    uuid person_id PK
    varchar_60 first_name
    varchar_80 family_name
    text age_group
    varchar_120 consent_given_by
    date consent_given_at
    integer created_by FK
    timestamptz created_at
    timestamptz removed_at "optional"
    integer person_no UK
  }
  pillars {
    integer pillar_id PK
    varchar_40 slug UK
    varchar_80 name
    text summary
    text goal
    integer sort_order
  }
  projects {
    integer project_id PK
    integer pillar_id FK
    varchar_80 slug UK
    varchar_120 name
    text kind
    text description
    varchar_60 province
    numeric latitude "optional"
    numeric longitude "optional"
    date start_date "optional"
    boolean is_sample
    varchar_20 stage "optional"
    date finished_on "optional"
  }
  security_alert_windows {
    timestamptz window_start PK
    integer hit_count
    timestamptz sent_at
  }
  security_decoy_events {
    integer decoy_event_id PK
    varchar_80 decoy_path
    varchar_10 http_method
    timestamptz created_at
  }
  site_photos {
    varchar_60 photo_key PK
    boolean in_use
    boolean shows_people
    integer updated_by FK "optional"
    timestamptz updated_at
  }
  site_settings {
    varchar_60 key PK
    text value
    integer updated_by FK "optional"
    timestamptz updated_at
  }
  staff_audit_events {
    integer staff_audit_event_id PK
    integer staff_user_id FK
    varchar_80 action
    varchar_80 target_type
    varchar_120 target_key "optional"
    jsonb details "optional"
    timestamptz created_at
  }
  staff_known_devices {
    integer known_device_id PK
    integer staff_user_id FK
    varchar_64 device_hash
    timestamptz first_seen_at
    timestamptz last_seen_at
  }
  staff_recovery_codes {
    integer recovery_code_id PK
    integer staff_user_id FK
    varchar_64 code_hash
    timestamptz created_at
    timestamptz used_at "optional"
  }
  staff_sessions {
    varchar_255 sid PK
    json sess
    timestamptz expire
  }
  staff_users {
    integer staff_user_id PK
    varchar_254 email UK
    varchar_120 full_name
    varchar_255 password_hash
    text role
    text totp_secret_ciphertext "optional"
    boolean totp_enabled
    bigint last_totp_counter "optional"
    boolean is_active
    timestamptz created_at
    timestamptz updated_at
    integer failed_login_count
    timestamptz failed_login_started_at "optional"
    timestamptz locked_until "optional"
    varchar_64 setup_token_hash UK "optional"
    timestamptz setup_expires_at "optional"
    text setup_totp_ciphertext "optional"
    timestamptz password_changed_at "optional"
  }
  university_problems {
    integer problem_id PK
    varchar_80 slug UK
    varchar_160 title
    text description
    varchar_200 skills
    integer pillar_id FK
    integer project_id FK "optional"
    text status
    date posted_on
    boolean is_sample
  }
  workers {
    uuid worker_id PK
    varchar_120 full_name
    integer created_by FK
    timestamptz created_at
  }
  pillars ||--o{ projects : "pillar_id"
  pillars ||--o{ university_problems : "pillar_id"
  projects ||--o{ field_entries : "project_id"
  contacts ||--o{ inquiries : "contact_id"
  inquiries ||--o{ inquiry_pillars : "inquiry_id"
  pillars ||--o{ inquiry_pillars : "pillar_id"
  inquiries ||--o{ inquiry_support_types : "inquiry_id"
  projects |o--o{ university_problems : "project_id"
  staff_users |o--o{ inquiries : "owner_user_id"
  inquiries ||--o{ inquiry_notes : "inquiry_id"
  staff_users ||--o{ inquiry_notes : "author_user_id"
  inquiries ||--o{ inquiry_additional_contacts : "inquiry_id"
  staff_users ||--o{ media_consent_events : "changed_by"
  staff_users ||--o{ staff_audit_events : "staff_user_id"
  staff_users |o--o{ inquiries : "archived_by_user_id"
  staff_users |o--o{ inquiry_notes : "archived_by_user_id"
  staff_users |o--o{ inquiry_additional_contacts : "archived_by_user_id"
  staff_users ||--o{ data_changes : "staff_user_id"
  staff_users |o--o{ cms_entries : "author_staff_id"
  cms_entries ||--o{ cms_revisions : "entry_id"
  staff_users |o--o{ cms_revisions : "created_by"
  cms_entries ||--o{ cms_entry_categories : "entry_id"
  cms_categories ||--o{ cms_entry_categories : "category_id"
  staff_users |o--o{ cms_media : "uploaded_by"
  staff_users ||--o{ staff_known_devices : "staff_user_id"
  staff_users ||--o{ staff_recovery_codes : "staff_user_id"
  staff_users |o--o{ field_entries : "recorded_by"
  field_entries ||--o{ field_photos : "entry_id"
  staff_users ||--o{ field_photos : "uploaded_by"
  staff_users ||--o{ field_sessions : "staff_user_id"
  staff_users |o--o{ site_photos : "updated_by"
  pillars |o--o{ donations : "pillar_id"
  field_entries |o--o{ field_entries : "parent_entry_id"
  staff_users |o--o{ field_entries : "sent_by"
  staff_users ||--o{ people : "created_by"
  staff_users ||--o{ workers : "created_by"
  field_entries ||--o{ entry_people : "entry_id"
  people ||--o{ entry_people : "person_id"
  field_entries ||--o{ entry_materials : "entry_id"
  contacts |o--o{ online_gifts : "contact_id"
  field_entries ||--o{ entry_wages : "entry_id"
  workers ||--o{ entry_wages : "worker_id"
  staff_users |o--o{ site_settings : "updated_by"
  field_entries ||--o{ field_entry_corrections : "entry_id"
  staff_users ||--o{ field_entry_corrections : "sent_by"
  staff_users |o--o{ field_entry_corrections : "decided_by"
  inquiries |o--o{ email_log : "inquiry_id"
```

## University board (added 3 Dec 2026)

Four tables from migration `20261210_03_university_board.js`. They are shown here on their own; the next run of `tools/export-erd.js` folds them into the diagram above. `university_problems`, `inquiries` and `staff_users` are in the diagram above.

```mermaid
erDiagram
  university_applications {
    integer application_id PK
    integer problem_id FK
    varchar_160 team_name
    varchar_160 university
    varchar_120 contact_name
    varchar_254 contact_email
    text members
    text proposal
    text status
    text decision_note "optional"
    integer inquiry_id FK "optional"
    boolean is_sample
    timestamptz created_at
    integer decided_by FK "optional"
    timestamptz decided_at "optional"
  }
  university_scores {
    integer score_id PK
    integer application_id FK
    integer reviewer_id FK
    smallint fit_score
    smallint feasibility_score
    smallint skills_score
    smallint cost_score
    text comment "optional"
    timestamptz created_at
    timestamptz updated_at
  }
  university_milestones {
    integer milestone_id PK
    integer application_id FK
    varchar_160 title
    date due_on "optional"
    integer amount_cents
    text status
    integer released_by FK "optional"
    timestamptz released_at "optional"
    timestamptz created_at
  }
  university_progress_reports {
    integer report_id PK
    integer milestone_id FK
    text summary
    timestamptz submitted_at
    integer received_by FK "optional"
  }
  university_problems ||--o{ university_applications : "problem_id"
  inquiries |o--o{ university_applications : "inquiry_id"
  staff_users |o--o{ university_applications : "decided_by"
  university_applications ||--o{ university_scores : "application_id"
  staff_users ||--o{ university_scores : "reviewer_id"
  university_applications ||--o{ university_milestones : "application_id"
  staff_users |o--o{ university_milestones : "released_by"
  university_milestones ||--o{ university_progress_reports : "milestone_id"
  staff_users |o--o{ university_progress_reports : "received_by"
```

`university_scores` allows one row per reviewer per application (unique on `application_id`, `reviewer_id`); each score is 1 to 5. `status` values: applications `to_score`, `approved`, `declined`, `withdrawn`; milestones `planned`, `report_received`, `released`.

## Saved AI reply drafts (added 3 Dec 2026)

One table from migration `20261211_01_inquiry_reply_drafts.js` (Kyle's Note 1). The first AI draft for an inquiry is made once and kept, so a reload or a second staff member does not ask Google again; each "Draft again with AI" adds a row. `used_in_note_id` is set when a reply that began as the draft is sent. `kind` is `auto` (made when the page opened) or `again`. Shown on its own; the next run of `tools/export-erd.js` folds it into the diagram above.

```mermaid
erDiagram
  inquiry_reply_drafts {
    integer reply_draft_id PK
    integer inquiry_id FK
    text body
    varchar_10 kind
    integer requested_by_user_id FK "optional"
    integer used_in_note_id FK "optional"
    timestamptz created_at
  }
  inquiries ||--o{ inquiry_reply_drafts : "inquiry_id"
  staff_users |o--o{ inquiry_reply_drafts : "requested_by_user_id"
  inquiry_notes |o--o{ inquiry_reply_drafts : "used_in_note_id"
```
