(in-package #:research-papers)

(defparameter *db-directory*
  (merge-pathnames ".local/share/research-papers/"
                   (user-homedir-pathname)))

(defparameter *db-path*
  (merge-pathnames "papers.db" *db-directory*))

(defparameter *db* nil
  "The active SQLite database handle.")

(defun ensure-db-directory ()
  "Create the database directory if it does not exist."
  (ensure-directories-exist *db-path*))

(defun connect-db ()
  "Open a connection to the SQLite database."
  (ensure-db-directory)
  (setf *db* (sqlite:connect (namestring *db-path*)))
  (init-db))

(defun disconnect-db ()
  "Close the database connection."
  (when *db*
    (sqlite:disconnect *db*)
    (setf *db* nil)))

(defun init-db ()
  "Create the papers table if it does not exist."
  (sqlite:execute-non-query *db*
    "CREATE TABLE IF NOT EXISTS papers (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       url TEXT NOT NULL,
       title TEXT,
       abstract TEXT,
       service_name TEXT,
       favicon_url TEXT,
       date_added TEXT NOT NULL,
       summary TEXT,
       notes TEXT,
       gpt_used INTEGER DEFAULT 0,
       starred INTEGER DEFAULT 0,
       flagged INTEGER DEFAULT 0,
       mininote TEXT DEFAULT ''
     )")
  ;; Migration: add columns if they don't exist (for existing databases)
  (handler-case
      (sqlite:execute-non-query *db* "ALTER TABLE papers ADD COLUMN starred INTEGER DEFAULT 0")
    (error () nil))
  (handler-case
      (sqlite:execute-non-query *db* "ALTER TABLE papers ADD COLUMN flagged INTEGER DEFAULT 0")
    (error () nil))
  (handler-case
      (sqlite:execute-non-query *db* "ALTER TABLE papers ADD COLUMN mininote TEXT DEFAULT ''")
    (error () nil))
  ;; Workspaces table
  (sqlite:execute-non-query *db*
    "CREATE TABLE IF NOT EXISTS workspaces (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       name TEXT NOT NULL,
       description TEXT DEFAULT '',
       is_default INTEGER DEFAULT 0,
       created_at TEXT NOT NULL
     )")
  ;; Ensure a default workspace exists
  (let ((count (first (first (sqlite:execute-to-list *db* "SELECT COUNT(*) FROM workspaces")))))
    (when (= count 0)
      (let ((now (local-time:format-timestring nil (local-time:now)
                   :format '(:year "-" (:month 2) "-" (:day 2) "T"
                             (:hour 2) ":" (:min 2) ":" (:sec 2) "Z"))))
        (sqlite:execute-non-query *db*
          "INSERT INTO workspaces (name, description, is_default, created_at) VALUES (?, ?, 1, ?)"
          "Default" "" now))))
  (sqlite:execute-non-query *db*
    "CREATE TABLE IF NOT EXISTS collections (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       name TEXT NOT NULL,
       description TEXT DEFAULT '',
       parent_id INTEGER DEFAULT NULL,
       workspace_id INTEGER DEFAULT NULL,
       created_at TEXT NOT NULL,
       FOREIGN KEY (parent_id) REFERENCES collections(id) ON DELETE SET NULL,
       FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE SET NULL
     )")
  (handler-case
      (sqlite:execute-non-query *db* "ALTER TABLE collections ADD COLUMN parent_id INTEGER DEFAULT NULL")
    (error () nil))
  (handler-case
      (sqlite:execute-non-query *db* "ALTER TABLE collections ADD COLUMN workspace_id INTEGER DEFAULT NULL")
    (error () nil))
  ;; Migration: add workspace_id to papers
  (handler-case
      (sqlite:execute-non-query *db* "ALTER TABLE papers ADD COLUMN workspace_id INTEGER DEFAULT NULL")
    (error () nil))
  ;; Assign existing papers/collections to default workspace if unassigned
  (let ((default-ws (first (first (sqlite:execute-to-list *db*
                    "SELECT id FROM workspaces WHERE is_default = 1 LIMIT 1")))))
    (when default-ws
      (sqlite:execute-non-query *db*
        "UPDATE papers SET workspace_id = ? WHERE workspace_id IS NULL" default-ws)
      (sqlite:execute-non-query *db*
        "UPDATE collections SET workspace_id = ? WHERE workspace_id IS NULL" default-ws)))
  (sqlite:execute-non-query *db*
    "CREATE TABLE IF NOT EXISTS paper_collections (
       paper_id INTEGER NOT NULL,
       collection_id INTEGER NOT NULL,
       PRIMARY KEY (paper_id, collection_id),
       FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE,
       FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE
     )")
  (sqlite:execute-non-query *db*
    "CREATE TABLE IF NOT EXISTS collection_notes (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       collection_id INTEGER NOT NULL,
       title TEXT NOT NULL,
       content TEXT DEFAULT '',
       created_at TEXT NOT NULL,
       updated_at TEXT NOT NULL,
       FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE
     )")
  ;; Macros table
  (sqlite:execute-non-query *db*
    "CREATE TABLE IF NOT EXISTS macros (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       name TEXT NOT NULL,
       description TEXT DEFAULT '',
       code TEXT NOT NULL,
       created_at TEXT NOT NULL,
       updated_at TEXT NOT NULL
     )")
  ;; PDF annotations table
  (sqlite:execute-non-query *db*
    "CREATE TABLE IF NOT EXISTS pdf_annotations (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       paper_id INTEGER NOT NULL,
       page INTEGER NOT NULL,
       content TEXT NOT NULL,
       highlight_text TEXT DEFAULT '',
       position_x REAL DEFAULT 0,
       position_y REAL DEFAULT 0,
       color TEXT DEFAULT 'yellow',
       created_at TEXT NOT NULL,
       FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE
     )")
  ;; Share tokens table
  (sqlite:execute-non-query *db*
    "CREATE TABLE IF NOT EXISTS share_tokens (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       token TEXT NOT NULL UNIQUE,
       collection_id INTEGER NOT NULL,
       label TEXT DEFAULT '',
       created_at TEXT NOT NULL,
       last_accessed_at TEXT,
       expires_at TEXT,
       remote_url TEXT,
       revoked INTEGER DEFAULT 0,
       FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE
     )")
  (ignore-errors
    (sqlite:execute-non-query *db*
      "ALTER TABLE share_tokens ADD COLUMN expires_at TEXT"))
  (ignore-errors
    (sqlite:execute-non-query *db*
      "ALTER TABLE share_tokens ADD COLUMN remote_url TEXT")))

(defun row-to-paper-alist (row)
  "Convert a database row (list) to a paper alist with camelCase keys."
  (when row
    (list (cons :id (nth 0 row))
          (cons :url (nth 1 row))
          (cons :title (nth 2 row))
          (cons :abstract (nth 3 row))
          (cons :service-name (nth 4 row))
          (cons :favicon-url (nth 5 row))
          (cons :date-added (nth 6 row))
          (cons :summary (nth 7 row))
          (cons :notes (nth 8 row))
          (cons :gpt-used (if (and (nth 9 row) (= (nth 9 row) 1)) t nil))
          (cons :starred (if (and (nth 10 row) (= (nth 10 row) 1)) t nil))
          (cons :flagged (if (and (nth 11 row) (= (nth 11 row) 1)) t nil))
          (cons :mininote (or (nth 12 row) ""))
          (cons :workspace-id (nth 13 row)))))

(defun get-all-papers (&key search service sort date-from date-to)
  "Retrieve all papers, optionally filtered by search term, service, and date range."
  (let ((query "SELECT id, url, title, abstract, service_name, favicon_url, date_added, summary, notes, gpt_used, starred, flagged, mininote, workspace_id FROM papers WHERE 1=1")
        (params '()))
    (when (and search (not (string= search "")))
      (setf query (concatenate 'string query
                               " AND (title LIKE ? OR abstract LIKE ? OR notes LIKE ?)"))
      (let ((pattern (concatenate 'string "%" search "%")))
        (push pattern params)
        (push pattern params)
        (push pattern params)))
    (when (and service (not (string= service "")))
      (setf query (concatenate 'string query " AND service_name = ?"))
      (push service params))
    (when (and date-from (not (string= date-from "")))
      (setf query (concatenate 'string query " AND date_added >= ?"))
      (push date-from params))
    (when (and date-to (not (string= date-to "")))
      (setf query (concatenate 'string query " AND date_added <= ?"))
      (push (concatenate 'string date-to "T23:59:59Z") params))
    (let ((order (cond
                   ((and sort (string= sort "date-asc")) " ORDER BY date_added ASC")
                   ((and sort (string= sort "title-asc")) " ORDER BY title ASC")
                   ((and sort (string= sort "title-desc")) " ORDER BY title DESC")
                   ((and sort (string= sort "service")) " ORDER BY service_name ASC")
                   (t " ORDER BY date_added DESC"))))
      (setf query (concatenate 'string query order)))
    (let ((rows (apply #'sqlite:execute-to-list *db* query (nreverse params))))
      (mapcar #'row-to-paper-alist rows))))

(defun get-paper-by-id (id)
  "Retrieve a single paper by ID."
  (let ((rows (sqlite:execute-to-list *db*
                "SELECT id, url, title, abstract, service_name, favicon_url, date_added, summary, notes, gpt_used, starred, flagged, mininote, workspace_id FROM papers WHERE id = ?"
                id)))
    (when rows
      (row-to-paper-alist (first rows)))))

(defun insert-paper (url title abstract service-name favicon-url summary gpt-used &optional workspace-id)
  "Insert a new paper and return its ID."
  (let ((date-added (local-time:format-timestring nil (local-time:now)
                      :format '(:year "-" (:month 2) "-" (:day 2) "T"
                                (:hour 2) ":" (:min 2) ":" (:sec 2) "Z")))
        (ws-id (or workspace-id
                   (first (first (sqlite:execute-to-list *db*
                     "SELECT id FROM workspaces WHERE is_default = 1 LIMIT 1"))))))
    (sqlite:execute-non-query *db*
      "INSERT INTO papers (url, title, abstract, service_name, favicon_url, date_added, summary, notes, gpt_used, workspace_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?)"
      url
      (or title "")
      (or abstract "")
      (or service-name "")
      (or favicon-url "")
      date-added
      (or summary "")
      (if gpt-used 1 0)
      ws-id)
    (sqlite:last-insert-rowid *db*)))

(defun update-paper (id fields)
  "Update paper fields. FIELDS is an alist of (column . value) pairs."
  (when fields
    (let* ((set-clauses (mapcar (lambda (f)
                                  (format nil "~a = ?" (car f)))
                                fields))
           (set-string (format nil "~{~a~^, ~}" set-clauses))
           (query (format nil "UPDATE papers SET ~a WHERE id = ?" set-string))
           (values (mapcar #'cdr fields)))
      (apply #'sqlite:execute-non-query *db* query (append values (list id)))))
  (get-paper-by-id id))

(defun delete-paper (id)
  "Delete a paper by ID."
  (sqlite:execute-non-query *db*
    "DELETE FROM papers WHERE id = ?" id))

(defun get-unique-services ()
  "Get a list of unique service names."
  (let ((rows (sqlite:execute-to-list *db*
                "SELECT DISTINCT service_name FROM papers WHERE service_name IS NOT NULL AND service_name != '' ORDER BY service_name")))
    (mapcar #'first rows)))

(defun update-paper-summary (id summary gpt-used)
  "Update just the summary and gpt_used fields for a paper."
  (sqlite:execute-non-query *db*
    "UPDATE papers SET summary = ?, gpt_used = ? WHERE id = ?"
    (or summary "") (if gpt-used 1 0) id)
  (get-paper-by-id id))

;;; ----- Workspaces -----

(defun row-to-workspace-alist (row)
  "Convert a database row to a workspace alist."
  (when row
    (list (cons :id (nth 0 row))
          (cons :name (nth 1 row))
          (cons :description (nth 2 row))
          (cons :is-default (if (and (nth 3 row) (= (nth 3 row) 1)) t nil))
          (cons :created-at (nth 4 row)))))

(defun get-all-workspaces ()
  "Retrieve all workspaces."
  (let ((rows (sqlite:execute-to-list *db*
                "SELECT id, name, description, is_default, created_at FROM workspaces ORDER BY is_default DESC, name ASC")))
    (mapcar #'row-to-workspace-alist rows)))

(defun get-workspace-by-id (id)
  "Retrieve a single workspace by ID."
  (let ((rows (sqlite:execute-to-list *db*
                "SELECT id, name, description, is_default, created_at FROM workspaces WHERE id = ?"
                id)))
    (when rows
      (row-to-workspace-alist (first rows)))))

(defun get-default-workspace-id ()
  "Get the ID of the default workspace."
  (first (first (sqlite:execute-to-list *db*
    "SELECT id FROM workspaces WHERE is_default = 1 LIMIT 1"))))

(defun create-workspace (name description)
  "Insert a new workspace and return its ID."
  (let ((created-at (local-time:format-timestring nil (local-time:now)
                      :format '(:year "-" (:month 2) "-" (:day 2) "T"
                                (:hour 2) ":" (:min 2) ":" (:sec 2) "Z"))))
    (sqlite:execute-non-query *db*
      "INSERT INTO workspaces (name, description, is_default, created_at) VALUES (?, ?, 0, ?)"
      (or name "") (or description "") created-at)
    (sqlite:last-insert-rowid *db*)))

(defun update-workspace (id name description)
  "Update a workspace's name and description."
  (sqlite:execute-non-query *db*
    "UPDATE workspaces SET name = ?, description = ? WHERE id = ?"
    (or name "") (or description "") id)
  (get-workspace-by-id id))

(defun set-default-workspace (id)
  "Set a workspace as the default (unset all others)."
  (sqlite:execute-non-query *db* "UPDATE workspaces SET is_default = 0")
  (sqlite:execute-non-query *db* "UPDATE workspaces SET is_default = 1 WHERE id = ?" id)
  (get-workspace-by-id id))

(defun delete-workspace (id)
  "Delete a workspace. Papers and collections are reassigned to default workspace."
  (let ((default-id (first (first (sqlite:execute-to-list *db*
                     "SELECT id FROM workspaces WHERE is_default = 1 AND id != ? LIMIT 1" id)))))
    (when default-id
      (sqlite:execute-non-query *db*
        "UPDATE papers SET workspace_id = ? WHERE workspace_id = ?" default-id id)
      (sqlite:execute-non-query *db*
        "UPDATE collections SET workspace_id = ? WHERE workspace_id = ?" default-id id))
    (sqlite:execute-non-query *db* "DELETE FROM workspaces WHERE id = ? AND is_default = 0" id)))

(defun get-papers-for-workspace (workspace-id &key search service sort date-from date-to)
  "Get all papers in a workspace."
  (let ((query "SELECT id, url, title, abstract, service_name, favicon_url, date_added, summary, notes, gpt_used, starred, flagged, mininote, workspace_id FROM papers WHERE workspace_id = ?")
        (params (list workspace-id)))
    (when (and search (not (string= search "")))
      (setf query (concatenate 'string query
                               " AND (title LIKE ? OR abstract LIKE ? OR notes LIKE ?)"))
      (let ((pattern (concatenate 'string "%" search "%")))
        (setf params (append params (list pattern pattern pattern)))))
    (when (and service (not (string= service "")))
      (setf query (concatenate 'string query " AND service_name = ?"))
      (setf params (append params (list service))))
    (when (and date-from (not (string= date-from "")))
      (setf query (concatenate 'string query " AND date_added >= ?"))
      (setf params (append params (list date-from))))
    (when (and date-to (not (string= date-to "")))
      (setf query (concatenate 'string query " AND date_added <= ?"))
      (setf params (append params (list (concatenate 'string date-to "T23:59:59Z")))))
    (let ((order (cond
                   ((and sort (string= sort "date-asc")) " ORDER BY date_added ASC")
                   ((and sort (string= sort "title-asc")) " ORDER BY title ASC")
                   ((and sort (string= sort "title-desc")) " ORDER BY title DESC")
                   ((and sort (string= sort "service")) " ORDER BY service_name ASC")
                   (t " ORDER BY date_added DESC"))))
      (setf query (concatenate 'string query order)))
    (let ((rows (apply #'sqlite:execute-to-list *db* query params)))
      (mapcar #'row-to-paper-alist rows))))

(defun get-unsorted-papers-for-workspace (workspace-id &key search sort)
  "Get papers in a workspace that are not in any collection."
  (let ((query "SELECT id, url, title, abstract, service_name, favicon_url, date_added, summary, notes, gpt_used, starred, flagged, mininote, workspace_id FROM papers WHERE workspace_id = ? AND id NOT IN (SELECT DISTINCT paper_id FROM paper_collections)")
        (params (list workspace-id)))
    (when (and search (not (string= search "")))
      (setf query (concatenate 'string query
                               " AND (title LIKE ? OR abstract LIKE ? OR notes LIKE ?)"))
      (let ((pattern (concatenate 'string "%" search "%")))
        (setf params (append params (list pattern pattern pattern)))))
    (let ((order (cond
                   ((and sort (string= sort "date-asc")) " ORDER BY date_added ASC")
                   ((and sort (string= sort "title-asc")) " ORDER BY title ASC")
                   ((and sort (string= sort "title-desc")) " ORDER BY title DESC")
                   ((and sort (string= sort "service")) " ORDER BY service_name ASC")
                   (t " ORDER BY date_added DESC"))))
      (setf query (concatenate 'string query order)))
    (let ((rows (apply #'sqlite:execute-to-list *db* query params)))
      (mapcar #'row-to-paper-alist rows))))

(defun get-collections-for-workspace (workspace-id)
  "Get collections belonging to a workspace."
  (let ((rows (sqlite:execute-to-list *db*
                "SELECT c.id, c.name, c.description, c.created_at,
                        COUNT(p.id) as paper_count, c.parent_id, c.workspace_id
                 FROM collections c
                 LEFT JOIN paper_collections pc ON c.id = pc.collection_id
                 LEFT JOIN papers p ON pc.paper_id = p.id
                 WHERE c.workspace_id = ?
                 GROUP BY c.id
                 ORDER BY c.name ASC"
                workspace-id)))
    (mapcar (lambda (row)
              (list (cons :id (nth 0 row))
                    (cons :name (nth 1 row))
                    (cons :description (nth 2 row))
                    (cons :created-at (nth 3 row))
                    (cons :paper-count (nth 4 row))
                    (cons :parent-id (nth 5 row))
                    (cons :workspace-id (nth 6 row))))
            rows)))

;;; ----- Collections -----

(defun row-to-collection-alist (row)
  "Convert a database row (list) to a collection alist."
  (when row
    (list (cons :id (nth 0 row))
          (cons :name (nth 1 row))
          (cons :description (nth 2 row))
          (cons :parent-id (nth 3 row))
          (cons :workspace-id (nth 4 row))
          (cons :created-at (nth 5 row)))))

(defun get-all-collections ()
  "Retrieve all collections with paper count."
  (let ((rows (sqlite:execute-to-list *db*
                "SELECT c.id, c.name, c.description, c.created_at,
                        COUNT(p.id) as paper_count, c.parent_id, c.workspace_id
                 FROM collections c
                 LEFT JOIN paper_collections pc ON c.id = pc.collection_id
                 LEFT JOIN papers p ON pc.paper_id = p.id
                 GROUP BY c.id
                 ORDER BY c.name ASC")))
    (mapcar (lambda (row)
              (list (cons :id (nth 0 row))
                    (cons :name (nth 1 row))
                    (cons :description (nth 2 row))
                    (cons :created-at (nth 3 row))
                    (cons :paper-count (nth 4 row))
                    (cons :parent-id (nth 5 row))
                    (cons :workspace-id (nth 6 row))))
            rows)))

(defun get-collection-by-id (id)
  "Retrieve a single collection by ID."
  (let ((rows (sqlite:execute-to-list *db*
                "SELECT id, name, description, parent_id, workspace_id, created_at FROM collections WHERE id = ?"
                id)))
    (when rows
      (row-to-collection-alist (first rows)))))

(defun create-collection (name description &optional parent-id workspace-id)
  "Insert a new collection and return its ID."
  (let ((created-at (local-time:format-timestring nil (local-time:now)
                      :format '(:year "-" (:month 2) "-" (:day 2) "T"
                                (:hour 2) ":" (:min 2) ":" (:sec 2) "Z")))
        (ws-id (or workspace-id (get-default-workspace-id))))
    (sqlite:execute-non-query *db*
      "INSERT INTO collections (name, description, parent_id, workspace_id, created_at) VALUES (?, ?, ?, ?, ?)"
      (or name "")
      (or description "")
      parent-id
      ws-id
      created-at)
    (sqlite:last-insert-rowid *db*)))

(defun update-collection (id name description)
  "Update a collection's name and description."
  (sqlite:execute-non-query *db*
    "UPDATE collections SET name = ?, description = ? WHERE id = ?"
    (or name "") (or description "") id)
  (get-collection-by-id id))

(defun delete-collection (id)
  "Delete a collection and its paper_collections entries."
  (sqlite:execute-non-query *db*
    "DELETE FROM paper_collections WHERE collection_id = ?" id)
  (sqlite:execute-non-query *db*
    "DELETE FROM collections WHERE id = ?" id))

(defun get-papers-for-collection (collection-id &key search sort)
  "Get papers in a collection with optional search and sort."
  (let ((query "SELECT p.id, p.url, p.title, p.abstract, p.service_name, p.favicon_url, p.date_added, p.summary, p.notes, p.gpt_used, p.starred, p.flagged, p.mininote, p.workspace_id
                FROM papers p
                INNER JOIN paper_collections pc ON p.id = pc.paper_id
                WHERE pc.collection_id = ?")
        (params (list collection-id)))
    (when (and search (not (string= search "")))
      (setf query (concatenate 'string query
                               " AND (p.title LIKE ? OR p.abstract LIKE ? OR p.notes LIKE ?)"))
      (let ((pattern (concatenate 'string "%" search "%")))
        (setf params (append params (list pattern pattern pattern)))))
    (let ((order (cond
                   ((and sort (string= sort "date-asc")) " ORDER BY p.date_added ASC")
                   ((and sort (string= sort "title-asc")) " ORDER BY p.title ASC")
                   ((and sort (string= sort "title-desc")) " ORDER BY p.title DESC")
                   ((and sort (string= sort "service")) " ORDER BY p.service_name ASC")
                   (t " ORDER BY p.date_added DESC"))))
      (setf query (concatenate 'string query order)))
    (let ((rows (apply #'sqlite:execute-to-list *db* query params)))
      (mapcar #'row-to-paper-alist rows))))

(defun get-unsorted-papers (&key search sort)
  "Get papers that are not in any collection."
  (let ((query "SELECT id, url, title, abstract, service_name, favicon_url, date_added, summary, notes, gpt_used, starred, flagged, mininote, workspace_id FROM papers WHERE id NOT IN (SELECT DISTINCT paper_id FROM paper_collections)")
        (params '()))
    (when (and search (not (string= search "")))
      (setf query (concatenate 'string query
                               " AND (title LIKE ? OR abstract LIKE ? OR notes LIKE ?)"))
      (let ((pattern (concatenate 'string "%" search "%")))
        (push pattern params)
        (push pattern params)
        (push pattern params)))
    (let ((order (cond
                   ((and sort (string= sort "date-asc")) " ORDER BY date_added ASC")
                   ((and sort (string= sort "title-asc")) " ORDER BY title ASC")
                   ((and sort (string= sort "title-desc")) " ORDER BY title DESC")
                   ((and sort (string= sort "service")) " ORDER BY service_name ASC")
                   (t " ORDER BY date_added DESC"))))
      (setf query (concatenate 'string query order)))
    (let ((rows (apply #'sqlite:execute-to-list *db* query (nreverse params))))
      (mapcar #'row-to-paper-alist rows))))

(defun get-unsorted-paper-count ()
  "Get count of papers not in any collection."
  (let ((rows (sqlite:execute-to-list *db*
                "SELECT COUNT(*) FROM papers WHERE id NOT IN (SELECT DISTINCT paper_id FROM paper_collections)")))
    (if rows (first (first rows)) 0)))

(defun get-collections-for-paper (paper-id)
  "Get which collections a paper belongs to."
  (let ((rows (sqlite:execute-to-list *db*
                "SELECT c.id, c.name FROM collections c
                 INNER JOIN paper_collections pc ON c.id = pc.collection_id
                 WHERE pc.paper_id = ?"
                paper-id)))
    (mapcar (lambda (row)
              (list (cons :id (nth 0 row))
                    (cons :name (nth 1 row))))
            rows)))

(defun add-paper-to-collection (paper-id collection-id)
  "Add a paper to a collection."
  (handler-case
      (sqlite:execute-non-query *db*
        "INSERT INTO paper_collections (paper_id, collection_id) VALUES (?, ?)"
        paper-id collection-id)
    (error () nil)))

(defun remove-paper-from-collection (paper-id collection-id)
  "Remove a paper from a collection."
  (sqlite:execute-non-query *db*
    "DELETE FROM paper_collections WHERE paper_id = ? AND collection_id = ?"
    paper-id collection-id))

;;; ----- Collection Notes -----

(defun row-to-note-alist (row)
  "Convert a database row to a note alist."
  (when row
    (list (cons :id (nth 0 row))
          (cons :collection-id (nth 1 row))
          (cons :title (nth 2 row))
          (cons :content (nth 3 row))
          (cons :created-at (nth 4 row))
          (cons :updated-at (nth 5 row)))))

(defun get-notes-for-collection (collection-id)
  "Get all notes in a collection."
  (let ((rows (sqlite:execute-to-list *db*
                "SELECT id, collection_id, title, content, created_at, updated_at
                 FROM collection_notes WHERE collection_id = ? ORDER BY updated_at DESC"
                collection-id)))
    (mapcar #'row-to-note-alist rows)))

(defun get-note-by-id (id)
  "Get a single note by ID."
  (let ((rows (sqlite:execute-to-list *db*
                "SELECT id, collection_id, title, content, created_at, updated_at
                 FROM collection_notes WHERE id = ?"
                id)))
    (when rows
      (row-to-note-alist (first rows)))))

(defun create-note (collection-id title content)
  "Create a new note in a collection."
  (let ((now (local-time:format-timestring nil (local-time:now)
               :format '(:year "-" (:month 2) "-" (:day 2) "T"
                         (:hour 2) ":" (:min 2) ":" (:sec 2) "Z"))))
    (sqlite:execute-non-query *db*
      "INSERT INTO collection_notes (collection_id, title, content, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)"
      collection-id (or title "") (or content "") now now)
    (sqlite:last-insert-rowid *db*)))

(defun update-note (id title content)
  "Update a note's title and content."
  (let ((now (local-time:format-timestring nil (local-time:now)
               :format '(:year "-" (:month 2) "-" (:day 2) "T"
                         (:hour 2) ":" (:min 2) ":" (:sec 2) "Z"))))
    (sqlite:execute-non-query *db*
      "UPDATE collection_notes SET title = ?, content = ?, updated_at = ? WHERE id = ?"
      (or title "") (or content "") now id))
  (get-note-by-id id))

(defun delete-note (id)
  "Delete a note by ID."
  (sqlite:execute-non-query *db*
    "DELETE FROM collection_notes WHERE id = ?" id))

;;; ----- Macros -----

(defun row-to-macro-alist (row)
  "Convert a database row to a macro alist."
  (when row
    (list (cons :id (nth 0 row))
          (cons :name (nth 1 row))
          (cons :description (nth 2 row))
          (cons :code (nth 3 row))
          (cons :created-at (nth 4 row))
          (cons :updated-at (nth 5 row)))))

(defun get-all-macros ()
  "Get all saved macros."
  (let ((rows (sqlite:execute-to-list *db*
                "SELECT id, name, description, code, created_at, updated_at FROM macros ORDER BY name ASC")))
    (mapcar #'row-to-macro-alist rows)))

(defun get-macro-by-id (id)
  "Get a single macro by ID."
  (let ((rows (sqlite:execute-to-list *db*
                "SELECT id, name, description, code, created_at, updated_at FROM macros WHERE id = ?"
                id)))
    (when rows
      (row-to-macro-alist (first rows)))))

(defun create-macro (name description code)
  "Create a new macro and return its ID."
  (let ((now (local-time:format-timestring nil (local-time:now)
               :format '(:year "-" (:month 2) "-" (:day 2) "T"
                         (:hour 2) ":" (:min 2) ":" (:sec 2) "Z"))))
    (sqlite:execute-non-query *db*
      "INSERT INTO macros (name, description, code, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
      (or name "") (or description "") (or code "") now now)
    (sqlite:last-insert-rowid *db*)))

(defun update-macro (id name description code)
  "Update a macro."
  (let ((now (local-time:format-timestring nil (local-time:now)
               :format '(:year "-" (:month 2) "-" (:day 2) "T"
                         (:hour 2) ":" (:min 2) ":" (:sec 2) "Z"))))
    (sqlite:execute-non-query *db*
      "UPDATE macros SET name = ?, description = ?, code = ?, updated_at = ? WHERE id = ?"
      (or name "") (or description "") (or code "") now id))
  (get-macro-by-id id))

(defun delete-macro (id)
  "Delete a macro by ID."
  (sqlite:execute-non-query *db*
    "DELETE FROM macros WHERE id = ?" id))

;;; PDF Annotations

(defun row-to-annotation-alist (row)
  "Convert a database row to an annotation alist."
  (when row
    (list (cons :id (nth 0 row))
          (cons :paper-id (nth 1 row))
          (cons :page (nth 2 row))
          (cons :content (nth 3 row))
          (cons :highlight-text (or (nth 4 row) ""))
          (cons :position-x (or (nth 5 row) 0))
          (cons :position-y (or (nth 6 row) 0))
          (cons :color (or (nth 7 row) "yellow"))
          (cons :created-at (nth 8 row)))))

(defun get-annotations-for-paper (paper-id)
  "Get all annotations for a paper, ordered by page then position."
  (let ((rows (sqlite:execute-to-list *db*
                "SELECT id, paper_id, page, content, highlight_text, position_x, position_y, color, created_at FROM pdf_annotations WHERE paper_id = ? ORDER BY page, position_y"
                paper-id)))
    (mapcar #'row-to-annotation-alist rows)))

(defun create-annotation (paper-id page content &key highlight-text position-x position-y color)
  "Create a new PDF annotation."
  (let ((now (local-time:format-timestring nil (local-time:now)
               :format '(:year "-" (:month 2) "-" (:day 2) "T"
                         (:hour 2) ":" (:min 2) ":" (:sec 2) "Z"))))
    (sqlite:execute-non-query *db*
      "INSERT INTO pdf_annotations (paper_id, page, content, highlight_text, position_x, position_y, color, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
      paper-id page (or content "") (or highlight-text "") (or position-x 0) (or position-y 0) (or color "yellow") now)
    (let ((id (sqlite:last-insert-rowid *db*)))
      (first (mapcar #'row-to-annotation-alist
                     (sqlite:execute-to-list *db*
                       "SELECT id, paper_id, page, content, highlight_text, position_x, position_y, color, created_at FROM pdf_annotations WHERE id = ?" id))))))

(defun update-annotation (id content &key color)
  "Update an annotation's content or color."
  (if color
      (sqlite:execute-non-query *db*
        "UPDATE pdf_annotations SET content = ?, color = ? WHERE id = ?" (or content "") color id)
      (sqlite:execute-non-query *db*
        "UPDATE pdf_annotations SET content = ? WHERE id = ?" (or content "") id))
  (first (mapcar #'row-to-annotation-alist
                 (sqlite:execute-to-list *db*
                   "SELECT id, paper_id, page, content, highlight_text, position_x, position_y, color, created_at FROM pdf_annotations WHERE id = ?" id))))

(defun delete-annotation (id)
  "Delete an annotation by ID."
  (sqlite:execute-non-query *db*
    "DELETE FROM pdf_annotations WHERE id = ?" id))

;;; ---- Share tokens ----

(defun generate-share-token ()
  "Generate a 32-character random hex token."
  (with-open-file (stream "/dev/urandom" :element-type '(unsigned-byte 8))
    (let ((bytes (make-array 16 :element-type '(unsigned-byte 8))))
      (read-sequence bytes stream)
      (format nil "~{~(~2,'0x~)~}" (coerce bytes 'list)))))

(defun row-to-share-token-alist (row)
  "Convert a database row to a share-token alist."
  (when row
    (list (cons :id (nth 0 row))
          (cons :token (nth 1 row))
          (cons :collection-id (nth 2 row))
          (cons :label (or (nth 3 row) ""))
          (cons :created-at (nth 4 row))
          (cons :last-accessed-at (nth 5 row))
          (cons :expires-at (nth 6 row))
          (cons :remote-url (nth 7 row))
          (cons :revoked (if (and (nth 8 row) (= (nth 8 row) 1)) t nil)))))

(defun create-share-token (collection-id &optional label)
  "Create a new share token for a collection."
  (let ((token (generate-share-token))
        (now (local-time:format-timestring nil (local-time:now)
               :format '(:year "-" (:month 2) "-" (:day 2) "T"
                         (:hour 2) ":" (:min 2) ":" (:sec 2) "Z"))))
    (sqlite:execute-non-query *db*
      "INSERT INTO share_tokens (token, collection_id, label, created_at) VALUES (?, ?, ?, ?)"
      token collection-id (or label "") now)
    (let ((id (sqlite:last-insert-rowid *db*)))
      (first (mapcar #'row-to-share-token-alist
                     (sqlite:execute-to-list *db*
                       "SELECT id, token, collection_id, label, created_at, last_accessed_at, expires_at, remote_url, revoked FROM share_tokens WHERE id = ?" id))))))

(defun get-share-tokens-for-collection (collection-id)
  "Get all share tokens for a collection."
  (mapcar #'row-to-share-token-alist
          (sqlite:execute-to-list *db*
            "SELECT id, token, collection_id, label, created_at, last_accessed_at, expires_at, remote_url, revoked FROM share_tokens WHERE collection_id = ? ORDER BY created_at DESC"
            collection-id)))

(defun get-share-token-by-token (token-string)
  "Look up a non-revoked share token by its string value."
  (first (mapcar #'row-to-share-token-alist
                 (sqlite:execute-to-list *db*
                   "SELECT id, token, collection_id, label, created_at, last_accessed_at, expires_at, remote_url, revoked FROM share_tokens WHERE token = ? AND revoked = 0"
                   token-string))))

(defun touch-share-token (token-string)
  "Update last_accessed_at for a token."
  (let ((now (local-time:format-timestring nil (local-time:now)
               :format '(:year "-" (:month 2) "-" (:day 2) "T"
                         (:hour 2) ":" (:min 2) ":" (:sec 2) "Z"))))
    (sqlite:execute-non-query *db*
      "UPDATE share_tokens SET last_accessed_at = ? WHERE token = ?" now token-string)))

(defun revoke-share-token (token-id)
  "Revoke a share token by ID."
  (sqlite:execute-non-query *db*
    "UPDATE share_tokens SET revoked = 1 WHERE id = ?" token-id))

(defun update-share-token-remote (token-id remote-url expires-at)
  "Update a share token with remote URL and expiry info."
  (sqlite:execute-non-query *db*
    "UPDATE share_tokens SET remote_url = ?, expires_at = ? WHERE id = ?"
    remote-url expires-at token-id))

(defun delete-share-token (token-id)
  "Delete a share token by ID."
  (sqlite:execute-non-query *db*
    "DELETE FROM share_tokens WHERE id = ?" token-id))
