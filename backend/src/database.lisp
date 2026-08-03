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
  (sqlite:execute-non-query *db*
    "CREATE TABLE IF NOT EXISTS collections (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       name TEXT NOT NULL,
       description TEXT DEFAULT '',
       created_at TEXT NOT NULL
     )")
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
     )"))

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
          (cons :mininote (or (nth 12 row) "")))))

(defun get-all-papers (&key search service sort date-from date-to)
  "Retrieve all papers, optionally filtered by search term, service, and date range."
  (let ((query "SELECT id, url, title, abstract, service_name, favicon_url, date_added, summary, notes, gpt_used, starred, flagged, mininote FROM papers WHERE 1=1")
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
                "SELECT id, url, title, abstract, service_name, favicon_url, date_added, summary, notes, gpt_used, starred, flagged, mininote FROM papers WHERE id = ?"
                id)))
    (when rows
      (row-to-paper-alist (first rows)))))

(defun insert-paper (url title abstract service-name favicon-url summary gpt-used)
  "Insert a new paper and return its ID."
  (let ((date-added (local-time:format-timestring nil (local-time:now)
                      :format '(:year "-" (:month 2) "-" (:day 2) "T"
                                (:hour 2) ":" (:min 2) ":" (:sec 2) "Z"))))
    (sqlite:execute-non-query *db*
      "INSERT INTO papers (url, title, abstract, service_name, favicon_url, date_added, summary, notes, gpt_used)
       VALUES (?, ?, ?, ?, ?, ?, ?, '', ?)"
      url
      (or title "")
      (or abstract "")
      (or service-name "")
      (or favicon-url "")
      date-added
      (or summary "")
      (if gpt-used 1 0))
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

;;; ----- Collections -----

(defun row-to-collection-alist (row)
  "Convert a database row (list) to a collection alist."
  (when row
    (list (cons :id (nth 0 row))
          (cons :name (nth 1 row))
          (cons :description (nth 2 row))
          (cons :created-at (nth 3 row)))))

(defun get-all-collections ()
  "Retrieve all collections with paper count."
  (let ((rows (sqlite:execute-to-list *db*
                "SELECT c.id, c.name, c.description, c.created_at,
                        COUNT(pc.paper_id) as paper_count
                 FROM collections c
                 LEFT JOIN paper_collections pc ON c.id = pc.collection_id
                 GROUP BY c.id
                 ORDER BY c.name ASC")))
    (mapcar (lambda (row)
              (list (cons :id (nth 0 row))
                    (cons :name (nth 1 row))
                    (cons :description (nth 2 row))
                    (cons :created-at (nth 3 row))
                    (cons :paper-count (nth 4 row))))
            rows)))

(defun get-collection-by-id (id)
  "Retrieve a single collection by ID."
  (let ((rows (sqlite:execute-to-list *db*
                "SELECT id, name, description, created_at FROM collections WHERE id = ?"
                id)))
    (when rows
      (row-to-collection-alist (first rows)))))

(defun create-collection (name description)
  "Insert a new collection and return its ID."
  (let ((created-at (local-time:format-timestring nil (local-time:now)
                      :format '(:year "-" (:month 2) "-" (:day 2) "T"
                                (:hour 2) ":" (:min 2) ":" (:sec 2) "Z"))))
    (sqlite:execute-non-query *db*
      "INSERT INTO collections (name, description, created_at) VALUES (?, ?, ?)"
      (or name "")
      (or description "")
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
  (let ((query "SELECT p.id, p.url, p.title, p.abstract, p.service_name, p.favicon_url, p.date_added, p.summary, p.notes, p.gpt_used, p.starred, p.flagged, p.mininote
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
  (let ((query "SELECT id, url, title, abstract, service_name, favicon_url, date_added, summary, notes, gpt_used, starred, flagged, mininote FROM papers WHERE id NOT IN (SELECT DISTINCT paper_id FROM paper_collections)")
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
