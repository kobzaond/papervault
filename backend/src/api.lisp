(in-package #:research-papers)

(defparameter *server* nil
  "The Hunchentoot acceptor instance.")

(defparameter *api-port* 8089
  "Port for the HTTP server.")

;;; ----- JSON Encoding Helpers -----

(defmethod cl-json:encode-json ((value (eql :false)) &optional stream)
  "Encode :FALSE as JSON false."
  (write-string "false" (or stream cl-json:*json-output*))
  nil)

(defun bool-to-json (value)
  "Convert a Lisp boolean to a JSON-compatible value for cl-json encoding.
Returns T (encodes to true) or :FALSE (encodes to false)."
  (if value t :false))

(defun encode-paper-to-json (paper)
  "Encode a paper alist to JSON with camelCase keys."
  (when paper
    (let ((collections (get-collections-for-paper (cdr (assoc :id paper)))))
      (list (cons :id (cdr (assoc :id paper)))
            (cons :url (or (cdr (assoc :url paper)) ""))
            (cons :title (or (cdr (assoc :title paper)) ""))
            (cons :abstract (or (cdr (assoc :abstract paper)) ""))
            (cons :service-name (or (cdr (assoc :service-name paper)) ""))
            (cons :favicon-url (or (cdr (assoc :favicon-url paper)) ""))
            (cons :date-added (or (cdr (assoc :date-added paper)) ""))
            (cons :summary (or (cdr (assoc :summary paper)) ""))
            (cons :notes (or (cdr (assoc :notes paper)) ""))
            (cons :gpt-used (bool-to-json (cdr (assoc :gpt-used paper))))
            (cons :starred (bool-to-json (cdr (assoc :starred paper))))
            (cons :flagged (bool-to-json (cdr (assoc :flagged paper))))
            (cons :mininote (or (cdr (assoc :mininote paper)) ""))
            (cons :workspace-id (cdr (assoc :workspace-id paper)))
            (cons :collections (or collections #()))))))

(defun json-response (data &key (status 200))
  "Set content type and return JSON encoded response."
  (setf (hunchentoot:content-type*) "application/json; charset=utf-8")
  (setf (hunchentoot:return-code*) status)
  (cl-json:encode-json-to-string data))

(defun json-error-response (message &key (status 400))
  "Return a JSON error response."
  (json-response (list (cons :error message)) :status status))

(defun read-json-body ()
  "Read and parse the JSON body of the current request."
  (handler-case
      (let ((body (hunchentoot:raw-post-data :force-text t)))
        (when (and body (not (string= body "")))
          (cl-json:decode-json-from-string body)))
    (error (e)
      (format t "~&[api] Error parsing JSON body: ~a~%" e)
      nil)))

;;; ----- CORS and Origin Checks -----

(defparameter *allowed-origins*
  '("tauri://localhost"          ; Tauri on Linux and macOS
    "http://tauri.localhost"     ; Tauri on Windows
    "https://tauri.localhost"
    "http://localhost:5173")     ; Vite dev server
  "Web origins allowed to call the API. The API runs user macros (arbitrary
Lisp), so requests from any other web page must be rejected outright, not
just hidden from it by CORS.")

(defun allowed-origin-p (origin)
  "True if ORIGIN is one of the PaperVault frontends."
  (member origin *allowed-origins* :test #'string=))

(defun allowed-host-p (host)
  "True if HOST is the loopback API address. Guards against DNS rebinding."
  (member host (list (format nil "localhost:~a" *api-port*)
                     (format nil "127.0.0.1:~a" *api-port*))
          :test #'string-equal))

(defun set-cors-headers (origin)
  "Set CORS headers for a request from an allowed ORIGIN."
  (setf (hunchentoot:header-out "Access-Control-Allow-Origin") origin)
  (setf (hunchentoot:header-out "Vary") "Origin")
  (setf (hunchentoot:header-out "Access-Control-Allow-Methods") "GET, POST, PUT, DELETE, OPTIONS")
  (setf (hunchentoot:header-out "Access-Control-Allow-Headers") "Content-Type, Authorization")
  (setf (hunchentoot:header-out "Access-Control-Max-Age") "86400"))

;;; ----- Route Dispatch -----

(defun extract-path-id (path prefix)
  "Extract an integer ID from a path like /api/papers/123."
  (let ((suffix (subseq path (length prefix))))
    (let ((id-str (if (find #\/ suffix)
                      (subseq suffix 0 (position #\/ suffix))
                      suffix)))
      (handler-case (parse-integer id-str)
        (error () nil)))))

(defclass api-acceptor (hunchentoot:acceptor)
  ()
  (:documentation "Custom acceptor for the research papers API."))

(defmethod hunchentoot:acceptor-dispatch-request ((acceptor api-acceptor) request)
  "Dispatch API requests based on path and method."
  (let ((origin (hunchentoot:header-in :origin request)))
    ;; Non-browser clients (curl, other local processes) send no Origin
    (unless (and (allowed-host-p (hunchentoot:header-in :host request))
                 (or (null origin) (allowed-origin-p origin)))
      (return-from hunchentoot:acceptor-dispatch-request
        (json-error-response "Forbidden" :status 403)))
    (when origin
      (set-cors-headers origin)))
  (let ((path (hunchentoot:script-name request))
        (method (hunchentoot:request-method request)))
    ;; Handle CORS preflight
    (when (eq method :options)
      (setf (hunchentoot:return-code*) 204)
      (return-from hunchentoot:acceptor-dispatch-request ""))
    (cond
      ;; GET /api/papers
      ((and (eq method :get)
            (string= path "/api/papers"))
       (handle-get-papers))

      ;; GET /api/papers/unsorted
      ((and (eq method :get)
            (string= path "/api/papers/unsorted"))
       (handle-get-unsorted-papers))

      ;; GET /api/papers/:id
      ((and (eq method :get)
            (cl-ppcre:scan "^/api/papers/\\d+$" path))
       (let ((id (extract-path-id path "/api/papers/")))
         (handle-get-paper id)))

      ;; POST /api/papers
      ((and (eq method :post)
            (string= path "/api/papers"))
       (handle-create-paper))

      ;; PUT /api/papers/:id
      ((and (eq method :put)
            (cl-ppcre:scan "^/api/papers/\\d+$" path))
       (let ((id (extract-path-id path "/api/papers/")))
         (handle-update-paper id)))

      ;; DELETE /api/papers/:id
      ((and (eq method :delete)
            (cl-ppcre:scan "^/api/papers/\\d+$" path))
       (let ((id (extract-path-id path "/api/papers/")))
         (handle-delete-paper id)))

      ;; GET /api/papers/:id/bibtex
      ((and (eq method :get)
            (cl-ppcre:scan "^/api/papers/\\d+/bibtex$" path))
       (let* ((trimmed (cl-ppcre:regex-replace "/bibtex$" path ""))
              (id (extract-path-id trimmed "/api/papers/")))
         (handle-get-bibtex id)))

      ;; POST /api/papers/:id/regenerate-summary
      ((and (eq method :post)
            (cl-ppcre:scan "^/api/papers/\\d+/regenerate-summary$" path))
       (let* ((trimmed (cl-ppcre:regex-replace "/regenerate-summary$" path ""))
              (id (extract-path-id trimmed "/api/papers/")))
         (handle-regenerate-summary id)))

      ;; GET /api/services
      ((and (eq method :get)
            (string= path "/api/services"))
       (handle-get-services))

      ;; GET /api/settings
      ((and (eq method :get)
            (string= path "/api/settings"))
       (handle-get-settings))

      ;; PUT /api/settings
      ((and (eq method :put)
            (string= path "/api/settings"))
       (handle-update-settings))

      ;; GET /api/workspaces
      ((and (eq method :get)
            (string= path "/api/workspaces"))
       (handle-get-workspaces))

      ;; POST /api/workspaces
      ((and (eq method :post)
            (string= path "/api/workspaces"))
       (handle-create-workspace))

      ;; PUT /api/workspaces/:id
      ((and (eq method :put)
            (cl-ppcre:scan "^/api/workspaces/\\d+$" path))
       (let ((id (extract-path-id path "/api/workspaces/")))
         (handle-update-workspace id)))

      ;; PUT /api/workspaces/:id/default
      ((and (eq method :put)
            (cl-ppcre:scan "^/api/workspaces/\\d+/default$" path))
       (let* ((trimmed (cl-ppcre:regex-replace "/default$" path ""))
              (id (extract-path-id trimmed "/api/workspaces/")))
         (handle-set-default-workspace id)))

      ;; DELETE /api/workspaces/:id
      ((and (eq method :delete)
            (cl-ppcre:scan "^/api/workspaces/\\d+$" path))
       (let ((id (extract-path-id path "/api/workspaces/")))
         (handle-delete-workspace id)))

      ;; GET /api/workspaces/:id/papers
      ((and (eq method :get)
            (cl-ppcre:scan "^/api/workspaces/\\d+/papers$" path))
       (let* ((trimmed (cl-ppcre:regex-replace "/papers$" path ""))
              (id (extract-path-id trimmed "/api/workspaces/")))
         (handle-get-workspace-papers id)))

      ;; GET /api/workspaces/:id/papers/unsorted
      ((and (eq method :get)
            (cl-ppcre:scan "^/api/workspaces/\\d+/papers/unsorted$" path))
       (let* ((trimmed (cl-ppcre:regex-replace "/papers/unsorted$" path ""))
              (id (extract-path-id trimmed "/api/workspaces/")))
         (handle-get-workspace-unsorted-papers id)))

      ;; GET /api/workspaces/:id/collections
      ((and (eq method :get)
            (cl-ppcre:scan "^/api/workspaces/\\d+/collections$" path))
       (let* ((trimmed (cl-ppcre:regex-replace "/collections$" path ""))
              (id (extract-path-id trimmed "/api/workspaces/")))
         (handle-get-workspace-collections id)))

      ;; GET /api/collections
      ((and (eq method :get)
            (string= path "/api/collections"))
       (handle-get-collections))

      ;; POST /api/collections
      ((and (eq method :post)
            (string= path "/api/collections"))
       (handle-create-collection))

      ;; PUT /api/collections/:id
      ((and (eq method :put)
            (cl-ppcre:scan "^/api/collections/\\d+$" path))
       (let ((id (extract-path-id path "/api/collections/")))
         (handle-update-collection id)))

      ;; DELETE /api/collections/:id/papers/:paperId
      ((and (eq method :delete)
            (cl-ppcre:scan "^/api/collections/\\d+/papers/\\d+$" path))
       (let* ((parts (cl-ppcre:split "/" path))
              (col-id (parse-integer (nth 3 parts)))
              (paper-id (parse-integer (nth 5 parts))))
         (handle-remove-paper-from-collection col-id paper-id)))

      ;; GET /api/collections/:id/papers
      ((and (eq method :get)
            (cl-ppcre:scan "^/api/collections/\\d+/papers" path))
       (let* ((trimmed (cl-ppcre:regex-replace "/papers.*$" path ""))
              (id (extract-path-id trimmed "/api/collections/")))
         (handle-get-collection-papers id)))

      ;; POST /api/collections/:id/papers
      ((and (eq method :post)
            (cl-ppcre:scan "^/api/collections/\\d+/papers$" path))
       (let* ((trimmed (cl-ppcre:regex-replace "/papers$" path ""))
              (id (extract-path-id trimmed "/api/collections/")))
         (handle-add-paper-to-collection id)))

      ;; DELETE /api/collections/:id
      ((and (eq method :delete)
            (cl-ppcre:scan "^/api/collections/\\d+$" path))
       (let ((id (extract-path-id path "/api/collections/")))
         (handle-delete-collection id)))

      ;; GET /api/collections/:id/notes
      ((and (eq method :get)
            (cl-ppcre:scan "^/api/collections/\\d+/notes$" path))
       (let* ((trimmed (cl-ppcre:regex-replace "/notes$" path ""))
              (id (extract-path-id trimmed "/api/collections/")))
         (handle-get-collection-notes id)))

      ;; POST /api/collections/:id/notes
      ((and (eq method :post)
            (cl-ppcre:scan "^/api/collections/\\d+/notes$" path))
       (let* ((trimmed (cl-ppcre:regex-replace "/notes$" path ""))
              (id (extract-path-id trimmed "/api/collections/")))
         (handle-create-note id)))

      ;; PUT /api/notes/:id
      ((and (eq method :put)
            (cl-ppcre:scan "^/api/notes/\\d+$" path))
       (let ((id (extract-path-id path "/api/notes/")))
         (handle-update-note id)))

      ;; DELETE /api/notes/:id
      ((and (eq method :delete)
            (cl-ppcre:scan "^/api/notes/\\d+$" path))
       (let ((id (extract-path-id path "/api/notes/")))
         (handle-delete-note id)))

      ;; GET /api/macros
      ((and (eq method :get)
            (string= path "/api/macros"))
       (handle-get-macros))

      ;; POST /api/macros
      ((and (eq method :post)
            (string= path "/api/macros"))
       (handle-create-macro))

      ;; PUT /api/macros/:id
      ((and (eq method :put)
            (cl-ppcre:scan "^/api/macros/\\d+$" path))
       (let ((id (extract-path-id path "/api/macros/")))
         (handle-update-macro id)))

      ;; DELETE /api/macros/:id
      ((and (eq method :delete)
            (cl-ppcre:scan "^/api/macros/\\d+$" path))
       (let ((id (extract-path-id path "/api/macros/")))
         (handle-delete-macro id)))

      ;; POST /api/macros/run
      ((and (eq method :post)
            (string= path "/api/macros/run"))
       (handle-run-macro))

      ;; GET /api/papers/:id/annotations
      ((and (eq method :get)
            (cl-ppcre:scan "^/api/papers/\\d+/annotations$" path))
       (let* ((trimmed (cl-ppcre:regex-replace "/annotations$" path ""))
              (id (extract-path-id trimmed "/api/papers/")))
         (handle-get-annotations id)))

      ;; POST /api/papers/:id/annotations
      ((and (eq method :post)
            (cl-ppcre:scan "^/api/papers/\\d+/annotations$" path))
       (let* ((trimmed (cl-ppcre:regex-replace "/annotations$" path ""))
              (id (extract-path-id trimmed "/api/papers/")))
         (handle-create-annotation id)))

      ;; PUT /api/annotations/:id
      ((and (eq method :put)
            (cl-ppcre:scan "^/api/annotations/\\d+$" path))
       (let ((id (extract-path-id path "/api/annotations/")))
         (handle-update-annotation id)))

      ;; DELETE /api/annotations/:id
      ((and (eq method :delete)
            (cl-ppcre:scan "^/api/annotations/\\d+$" path))
       (let ((id (extract-path-id path "/api/annotations/")))
         (handle-delete-annotation id)))

      ;; GET /api/collections/:id/shares
      ((and (eq method :get)
            (cl-ppcre:scan "^/api/collections/\\d+/shares$" path))
       (let* ((trimmed (cl-ppcre:regex-replace "/shares$" path ""))
              (id (extract-path-id trimmed "/api/collections/")))
         (handle-get-collection-shares id)))

      ;; POST /api/collections/:id/shares
      ((and (eq method :post)
            (cl-ppcre:scan "^/api/collections/\\d+/shares$" path))
       (let* ((trimmed (cl-ppcre:regex-replace "/shares$" path ""))
              (id (extract-path-id trimmed "/api/collections/")))
         (handle-create-share id)))

      ;; PUT /api/shares/:id/remote
      ((and (eq method :put)
            (cl-ppcre:scan "^/api/shares/\\d+/remote$" path))
       (let* ((id-str (subseq path (length "/api/shares/")))
              (id (parse-integer id-str :junk-allowed t)))
         (handle-update-share-remote id)))

      ;; DELETE /api/shares/:id
      ((and (eq method :delete)
            (cl-ppcre:scan "^/api/shares/\\d+$" path))
       (let ((id (extract-path-id path "/api/shares/")))
         (handle-delete-share id)))

      ;; GET /api/shared/:token
      ((and (eq method :get)
            (cl-ppcre:scan "^/api/shared/[a-f0-9]{32}$" path))
       (let ((token (subseq path (length "/api/shared/"))))
         (handle-get-shared-collection token)))

      ;; GET /api/shared/:token/papers
      ((and (eq method :get)
            (cl-ppcre:scan "^/api/shared/[a-f0-9]{32}/papers$" path))
       (let ((token (subseq path (length "/api/shared/")
                            (+ (length "/api/shared/") 32))))
         (handle-get-shared-papers token)))

      ;; POST /api/shared/:token/papers
      ((and (eq method :post)
            (cl-ppcre:scan "^/api/shared/[a-f0-9]{32}/papers$" path))
       (let ((token (subseq path (length "/api/shared/")
                            (+ (length "/api/shared/") 32))))
         (handle-add-shared-paper token)))

      ;; PUT /api/shared/:token/papers/:id
      ((and (eq method :put)
            (cl-ppcre:scan "^/api/shared/[a-f0-9]{32}/papers/\\d+$" path))
       (let* ((token (subseq path (length "/api/shared/")
                             (+ (length "/api/shared/") 32)))
              (id (extract-path-id path (format nil "/api/shared/~a/papers/" token))))
         (handle-update-shared-paper token id)))

      ;; DELETE /api/shared/:token/papers/:id
      ((and (eq method :delete)
            (cl-ppcre:scan "^/api/shared/[a-f0-9]{32}/papers/\\d+$" path))
       (let* ((token (subseq path (length "/api/shared/")
                             (+ (length "/api/shared/") 32)))
              (id (extract-path-id path (format nil "/api/shared/~a/papers/" token))))
         (handle-delete-shared-paper token id)))

      ;; 404
      (t
       (json-error-response "Not found" :status 404)))))

;;; ----- Route Handlers -----

(defun handle-get-papers ()
  "Handle GET /api/papers with optional query params."
  (let ((search (hunchentoot:get-parameter "search"))
        (service (hunchentoot:get-parameter "service"))
        (sort-by (hunchentoot:get-parameter "sort"))
        (collection (hunchentoot:get-parameter "collection"))
        (date-from (hunchentoot:get-parameter "date_from"))
        (date-to (hunchentoot:get-parameter "date_to")))
    (let ((papers (if (and collection (not (string= collection "")))
                      (let ((col-id (handler-case (parse-integer collection)
                                      (error () nil))))
                        (if col-id
                            (get-papers-for-collection col-id :search search :sort sort-by)
                            (get-all-papers :search search :service service :sort sort-by
                                            :date-from date-from :date-to date-to)))
                      (get-all-papers :search search :service service :sort sort-by
                                      :date-from date-from :date-to date-to))))
      (setf (hunchentoot:content-type*) "application/json; charset=utf-8")
      (setf (hunchentoot:return-code*) 200)
      (if papers
          (cl-json:encode-json-to-string (mapcar #'encode-paper-to-json papers))
          "[]"))))

(defun handle-get-unsorted-papers ()
  "Handle GET /api/papers/unsorted."
  (let* ((search (hunchentoot:get-parameter "search"))
         (sort (hunchentoot:get-parameter "sort"))
         (papers (get-unsorted-papers :search search :sort sort))
         (encoded (mapcar #'encode-paper-to-json papers)))
    (if encoded
        (json-response encoded)
        (json-response #()))))

(defun handle-get-paper (id)
  "Handle GET /api/papers/:id."
  (let ((paper (get-paper-by-id id)))
    (if paper
        (json-response (encode-paper-to-json paper))
        (json-error-response "Paper not found" :status 404))))

(defun handle-create-paper ()
  "Handle POST /api/papers."
  (let ((body (read-json-body)))
    (unless body
      (return-from handle-create-paper
        (json-error-response "Invalid JSON body")))
    (let ((url (cdr (assoc :url body)))
          (use-gpt (or (cdr (assoc :use--gpt body))
                       (cdr (assoc :use-gpt body))))
          (workspace-id (cdr (assoc :workspace-id body))))
      (unless (and url (not (string= url "")))
        (return-from handle-create-paper
          (json-error-response "URL is required")))
      ;; Scrape metadata
      (let ((metadata (scrape-paper-metadata url)))
        (let ((title (cdr (assoc :title metadata)))
              (abstract (cdr (assoc :abstract metadata)))
              (service-name (cdr (assoc :service-name metadata)))
              (favicon-url (cdr (assoc :favicon-url metadata))))
          ;; Insert into database immediately (no waiting for GPT)
          (let ((id (insert-paper url title abstract service-name favicon-url nil nil workspace-id)))
            ;; Generate summary in background thread
            (when (and use-gpt (should-use-gpt-p))
              (let ((paper-id id)
                    (p-title title)
                    (p-abstract abstract)
                    (p-url url))
                (sb-thread:make-thread
                 (lambda ()
                   (handler-case
                       (let ((summary (generate-summary p-title p-abstract p-url)))
                         (when summary
                           (update-paper-summary paper-id summary t)))
                     (error (e)
                       (format t "~&[api] Background summary generation failed: ~a~%" e))))
                 :name (format nil "gpt-summary-~a" id))))
            (let ((paper (get-paper-by-id id)))
              (json-response (encode-paper-to-json paper) :status 201))))))))

(defun handle-update-paper (id)
  "Handle PUT /api/papers/:id."
  (let ((paper (get-paper-by-id id)))
    (unless paper
      (return-from handle-update-paper
        (json-error-response "Paper not found" :status 404)))
    (let ((body (read-json-body)))
      (unless body
        (return-from handle-update-paper
          (json-error-response "Invalid JSON body")))
      ;; Build the fields to update
      (let ((fields '()))
        (when (assoc :title body)
          (push (cons "title" (cdr (assoc :title body))) fields))
        (when (assoc :abstract body)
          (push (cons "abstract" (cdr (assoc :abstract body))) fields))
        (when (assoc :notes body)
          (push (cons "notes" (cdr (assoc :notes body))) fields))
        (when (assoc :summary body)
          (push (cons "summary" (cdr (assoc :summary body))) fields))
        (when (assoc :url body)
          (push (cons "url" (cdr (assoc :url body))) fields))
        (when (assoc :service-name body)
          (push (cons "service_name" (cdr (assoc :service-name body))) fields))
        (when (assoc :favicon-url body)
          (push (cons "favicon_url" (cdr (assoc :favicon-url body))) fields))
        (when (assoc :starred body)
          (push (cons "starred" (if (cdr (assoc :starred body)) 1 0)) fields))
        (when (assoc :flagged body)
          (push (cons "flagged" (if (cdr (assoc :flagged body)) 1 0)) fields))
        (when (assoc :mininote body)
          (push (cons "mininote" (or (cdr (assoc :mininote body)) "")) fields))
        (let ((updated (update-paper id fields)))
          (json-response (encode-paper-to-json updated)))))))

(defun handle-delete-paper (id)
  "Handle DELETE /api/papers/:id."
  (let ((paper (get-paper-by-id id)))
    (unless paper
      (return-from handle-delete-paper
        (json-error-response "Paper not found" :status 404)))
    (delete-paper id)
    (json-response (list (cons :message "Paper deleted")))))

(defun handle-regenerate-summary (id)
  "Handle POST /api/papers/:id/regenerate-summary."
  (let ((paper (get-paper-by-id id)))
    (unless paper
      (return-from handle-regenerate-summary
        (json-error-response "Paper not found" :status 404)))
    (unless (should-use-gpt-p)
      (return-from handle-regenerate-summary
        (json-error-response "GPT not configured or disabled")))
    (let* ((title (cdr (assoc :title paper)))
           (abstract (cdr (assoc :abstract paper)))
           (url (cdr (assoc :url paper)))
           (summary (generate-summary title abstract url)))
      (if summary
          (let ((updated (update-paper-summary id summary t)))
            (json-response (encode-paper-to-json updated)))
          (json-error-response "Failed to generate summary" :status 500)))))

(defun fetch-bibtex-via-gpt (url title)
  "Use GPT to find/generate a proper BibTeX citation for a paper."
  (let ((api-key (get-setting :openai-api-key))
        (model (or (get-setting :gpt-model) "gpt-5.6-luna")))
    (when (or (null api-key) (string= api-key ""))
      (return-from fetch-bibtex-via-gpt nil))
    (handler-case
        (let* ((prompt (format nil "Find or generate an accurate BibTeX citation for this paper:~%URL: ~a~%Title: ~a~%~%Return ONLY the BibTeX entry (starting with @), nothing else. Include authors, year, journal/conference, volume, pages if known. Use the correct entry type (@article, @inproceedings, @misc, etc.)." url title))
               (request-body
                 (let ((cl-json:*json-identifier-name-to-lisp* #'identity)
                       (cl-json:*lisp-identifier-name-to-json* #'identity))
                   (cl-json:encode-json-to-string
                     `(("model" . ,model)
                       ("messages" . ((("role" . "user")
                                       ("content" . ,prompt))))
                       ("max_tokens" . 500)
                       ("temperature" . 0.0))))))
          (multiple-value-bind (body status)
              (dex:get "https://api.openai.com/v1/chat/completions"
                :method :post
                :headers `(("Authorization" . ,(format nil "Bearer ~a" api-key))
                           ("Content-Type" . "application/json"))
                :content request-body
                :connect-timeout 15
                :read-timeout 30
                :force-string t)
            (when (= status 200)
              (let* ((json (cl-json:decode-json-from-string body))
                     (choices (cdr (assoc :choices json)))
                     (message (cdr (assoc :message (first choices))))
                     (content (cdr (assoc :content message))))
                (when (and content (cl-ppcre:scan "@" content))
                  ;; Extract just the BibTeX entry
                  (let ((match (cl-ppcre:scan-to-strings "(@\\w+\\{[^}]*(?:\\{[^}]*\\}[^}]*)*\\})" content)))
                    (or match (str:trim content))))))))
      (error (e)
        (format t "~&[api] GPT BibTeX error: ~a~%" e)
        nil))))

(defun handle-get-bibtex (id)
  "Handle GET /api/papers/:id/bibtex. Fetch real BibTeX, try GPT, or generate a fallback."
  (let ((paper (get-paper-by-id id)))
    (unless paper
      (return-from handle-get-bibtex
        (json-error-response "Paper not found" :status 404)))
    (let* ((url (cdr (assoc :url paper)))
           (title (or (cdr (assoc :title paper)) "Untitled"))
           (bibtex (fetch-bibtex-for-url url)))
      (when bibtex
        (return-from handle-get-bibtex
          (json-response (list (cons :bibtex bibtex) (cons :source "fetched")))))
      ;; Try GPT
      (let ((gpt-bibtex (fetch-bibtex-via-gpt url title)))
        (when gpt-bibtex
          (return-from handle-get-bibtex
            (json-response (list (cons :bibtex gpt-bibtex) (cons :source "gpt"))))))
      ;; Final fallback: generate minimal entry
      (let* ((date-str (or (cdr (assoc :date-added paper)) ""))
             (year (if (>= (length date-str) 4) (subseq date-str 0 4) ""))
             (service (or (cdr (assoc :service-name paper)) "web"))
             (cite-key (format nil "~a~a~a"
                         (cl-ppcre:regex-replace-all "[^a-zA-Z]" service "")
                         year
                         (cl-ppcre:regex-replace-all "[^a-zA-Z]"
                           (subseq title 0 (min 20 (length title))) "")))
             (fallback (format nil "@article{~a,~%  title  = {~a},~%  year   = {~a},~%  url    = {~a},~%  note   = {Accessed: ~a}~%}"
                         cite-key title year url
                         (if (>= (length date-str) 10) (subseq date-str 0 10) date-str))))
        (json-response (list (cons :bibtex fallback) (cons :source "generated")))))))

(defun handle-get-services ()
  "Handle GET /api/services."
  (let ((services (get-unique-services)))
    (setf (hunchentoot:content-type*) "application/json; charset=utf-8")
    (setf (hunchentoot:return-code*) 200)
    (if services
        (cl-json:encode-json-to-string services)
        "[]")))

(defun handle-get-settings ()
  "Handle GET /api/settings."
  (json-response (settings-to-json-alist)))

(defun handle-update-settings ()
  "Handle PUT /api/settings."
  (let ((body (read-json-body)))
    (unless body
      (return-from handle-update-settings
        (json-error-response "Invalid JSON body")))
    (let ((settings (json-to-settings-alist body)))
      (update-settings settings)
      (json-response (settings-to-json-alist)))))

;;; ----- Workspace Handlers -----

(defun encode-workspace-to-json (workspace)
  "Encode a workspace alist to JSON."
  (when workspace
    (list (cons :id (cdr (assoc :id workspace)))
          (cons :name (or (cdr (assoc :name workspace)) ""))
          (cons :description (or (cdr (assoc :description workspace)) ""))
          (cons :is-default (bool-to-json (cdr (assoc :is-default workspace))))
          (cons :created-at (or (cdr (assoc :created-at workspace)) "")))))

(defun handle-get-workspaces ()
  "Handle GET /api/workspaces."
  (let ((workspaces (get-all-workspaces)))
    (setf (hunchentoot:content-type*) "application/json; charset=utf-8")
    (setf (hunchentoot:return-code*) 200)
    (if workspaces
        (cl-json:encode-json-to-string (mapcar #'encode-workspace-to-json workspaces))
        "[]")))

(defun handle-create-workspace ()
  "Handle POST /api/workspaces."
  (let ((body (read-json-body)))
    (unless body
      (return-from handle-create-workspace
        (json-error-response "Invalid JSON body")))
    (let ((name (cdr (assoc :name body)))
          (description (or (cdr (assoc :description body)) "")))
      (unless (and name (not (string= name "")))
        (return-from handle-create-workspace
          (json-error-response "Name is required")))
      (let ((id (create-workspace name description)))
        (let ((workspace (get-workspace-by-id id)))
          (json-response (encode-workspace-to-json workspace) :status 201))))))

(defun handle-update-workspace (id)
  "Handle PUT /api/workspaces/:id."
  (let ((workspace (get-workspace-by-id id)))
    (unless workspace
      (return-from handle-update-workspace
        (json-error-response "Workspace not found" :status 404)))
    (let ((body (read-json-body)))
      (unless body
        (return-from handle-update-workspace
          (json-error-response "Invalid JSON body")))
      (let ((name (or (cdr (assoc :name body)) (cdr (assoc :name workspace))))
            (description (or (cdr (assoc :description body)) (cdr (assoc :description workspace)))))
        (let ((updated (update-workspace id name description)))
          (json-response (encode-workspace-to-json updated)))))))

(defun handle-set-default-workspace (id)
  "Handle PUT /api/workspaces/:id/default."
  (let ((workspace (get-workspace-by-id id)))
    (unless workspace
      (return-from handle-set-default-workspace
        (json-error-response "Workspace not found" :status 404)))
    (let ((updated (set-default-workspace id)))
      (json-response (encode-workspace-to-json updated)))))

(defun handle-delete-workspace (id)
  "Handle DELETE /api/workspaces/:id."
  (let ((workspace (get-workspace-by-id id)))
    (unless workspace
      (return-from handle-delete-workspace
        (json-error-response "Workspace not found" :status 404)))
    (when (cdr (assoc :is-default workspace))
      (return-from handle-delete-workspace
        (json-error-response "Cannot delete the default workspace" :status 400)))
    (delete-workspace id)
    (json-response (list (cons :message "Workspace deleted")))))

(defun handle-get-workspace-papers (workspace-id)
  "Handle GET /api/workspaces/:id/papers."
  (let ((workspace (get-workspace-by-id workspace-id)))
    (unless workspace
      (return-from handle-get-workspace-papers
        (json-error-response "Workspace not found" :status 404)))
    (let ((search (hunchentoot:get-parameter "search"))
          (service (hunchentoot:get-parameter "service"))
          (sort-by (hunchentoot:get-parameter "sort"))
          (date-from (hunchentoot:get-parameter "date_from"))
          (date-to (hunchentoot:get-parameter "date_to")))
      (let ((papers (get-papers-for-workspace workspace-id
                      :search search :service service :sort sort-by
                      :date-from date-from :date-to date-to)))
        (setf (hunchentoot:content-type*) "application/json; charset=utf-8")
        (setf (hunchentoot:return-code*) 200)
        (if papers
            (cl-json:encode-json-to-string (mapcar #'encode-paper-to-json papers))
            "[]")))))

(defun handle-get-workspace-unsorted-papers (workspace-id)
  "Handle GET /api/workspaces/:id/papers/unsorted."
  (let ((workspace (get-workspace-by-id workspace-id)))
    (unless workspace
      (return-from handle-get-workspace-unsorted-papers
        (json-error-response "Workspace not found" :status 404)))
    (let ((search (hunchentoot:get-parameter "search"))
          (sort-by (hunchentoot:get-parameter "sort")))
      (let ((papers (get-unsorted-papers-for-workspace workspace-id
                      :search search :sort sort-by)))
        (setf (hunchentoot:content-type*) "application/json; charset=utf-8")
        (setf (hunchentoot:return-code*) 200)
        (if papers
            (cl-json:encode-json-to-string (mapcar #'encode-paper-to-json papers))
            "[]")))))

(defun handle-get-workspace-collections (workspace-id)
  "Handle GET /api/workspaces/:id/collections."
  (let ((workspace (get-workspace-by-id workspace-id)))
    (unless workspace
      (return-from handle-get-workspace-collections
        (json-error-response "Workspace not found" :status 404)))
    (let ((collections (get-collections-for-workspace workspace-id)))
      (setf (hunchentoot:content-type*) "application/json; charset=utf-8")
      (setf (hunchentoot:return-code*) 200)
      (if collections
          (cl-json:encode-json-to-string (mapcar #'encode-collection-to-json collections))
          "[]"))))

;;; ----- Collection Handlers -----

(defun encode-collection-to-json (collection)
  "Encode a collection alist to JSON."
  (when collection
    (list (cons :id (cdr (assoc :id collection)))
          (cons :name (or (cdr (assoc :name collection)) ""))
          (cons :description (or (cdr (assoc :description collection)) ""))
          (cons :parent-id (cdr (assoc :parent-id collection)))
          (cons :workspace-id (cdr (assoc :workspace-id collection)))
          (cons :created-at (or (cdr (assoc :created-at collection)) ""))
          (cons :paper-count (or (cdr (assoc :paper-count collection)) 0)))))

(defun handle-get-collections ()
  "Handle GET /api/collections."
  (let ((collections (get-all-collections)))
    (setf (hunchentoot:content-type*) "application/json; charset=utf-8")
    (setf (hunchentoot:return-code*) 200)
    (if collections
        (cl-json:encode-json-to-string (mapcar #'encode-collection-to-json collections))
        "[]")))

(defun handle-create-collection ()
  "Handle POST /api/collections."
  (let ((body (read-json-body)))
    (unless body
      (return-from handle-create-collection
        (json-error-response "Invalid JSON body")))
    (let ((name (cdr (assoc :name body)))
          (description (or (cdr (assoc :description body)) ""))
          (parent-id (cdr (assoc :parent-id body)))
          (workspace-id (cdr (assoc :workspace-id body))))
      (unless (and name (not (string= name "")))
        (return-from handle-create-collection
          (json-error-response "Name is required")))
      (let ((id (create-collection name description parent-id workspace-id)))
        (let ((collection (get-collection-by-id id)))
          (json-response (encode-collection-to-json
                          (append collection (list (cons :paper-count 0))))
                         :status 201))))))

(defun handle-update-collection (id)
  "Handle PUT /api/collections/:id."
  (let ((collection (get-collection-by-id id)))
    (unless collection
      (return-from handle-update-collection
        (json-error-response "Collection not found" :status 404)))
    (let ((body (read-json-body)))
      (unless body
        (return-from handle-update-collection
          (json-error-response "Invalid JSON body")))
      (let ((name (or (cdr (assoc :name body))
                      (cdr (assoc :name collection))))
            (description (or (cdr (assoc :description body))
                             (cdr (assoc :description collection)))))
        (let ((updated (update-collection id name description)))
          (json-response (encode-collection-to-json
                          (append updated (list (cons :paper-count 0))))))))))

(defun handle-delete-collection (id)
  "Handle DELETE /api/collections/:id."
  (let ((collection (get-collection-by-id id)))
    (unless collection
      (return-from handle-delete-collection
        (json-error-response "Collection not found" :status 404)))
    (delete-collection id)
    (json-response (list (cons :message "Collection deleted")))))

(defun handle-get-collection-papers (id)
  "Handle GET /api/collections/:id/papers."
  (let ((collection (get-collection-by-id id)))
    (unless collection
      (return-from handle-get-collection-papers
        (json-error-response "Collection not found" :status 404)))
    (let ((search (hunchentoot:get-parameter "search"))
          (sort-by (hunchentoot:get-parameter "sort")))
      (let ((papers (get-papers-for-collection id :search search :sort sort-by)))
        (setf (hunchentoot:content-type*) "application/json; charset=utf-8")
        (setf (hunchentoot:return-code*) 200)
        (if papers
            (cl-json:encode-json-to-string (mapcar #'encode-paper-to-json papers))
            "[]")))))

(defun handle-add-paper-to-collection (collection-id)
  "Handle POST /api/collections/:id/papers."
  (let ((collection (get-collection-by-id collection-id)))
    (unless collection
      (return-from handle-add-paper-to-collection
        (json-error-response "Collection not found" :status 404)))
    (let ((body (read-json-body)))
      (unless body
        (return-from handle-add-paper-to-collection
          (json-error-response "Invalid JSON body")))
      (let ((paper-id (cdr (assoc :paper-id body))))
        (unless paper-id
          (return-from handle-add-paper-to-collection
            (json-error-response "paperId is required")))
        (let ((paper (get-paper-by-id paper-id)))
          (unless paper
            (return-from handle-add-paper-to-collection
              (json-error-response "Paper not found" :status 404)))
          (add-paper-to-collection paper-id collection-id)
          (json-response (list (cons :message "Paper added to collection")) :status 200))))))

(defun handle-remove-paper-from-collection (collection-id paper-id)
  "Handle DELETE /api/collections/:id/papers/:paperId."
  (let ((collection (get-collection-by-id collection-id)))
    (unless collection
      (return-from handle-remove-paper-from-collection
        (json-error-response "Collection not found" :status 404)))
    (remove-paper-from-collection paper-id collection-id)
    (json-response (list (cons :message "Paper removed from collection")))))

;;; ----- Collection Notes Handlers -----

(defun encode-note-to-json (note)
  "Encode a note alist to JSON."
  (when note
    (list (cons :id (cdr (assoc :id note)))
          (cons :collection-id (cdr (assoc :collection-id note)))
          (cons :title (or (cdr (assoc :title note)) ""))
          (cons :content (or (cdr (assoc :content note)) ""))
          (cons :created-at (or (cdr (assoc :created-at note)) ""))
          (cons :updated-at (or (cdr (assoc :updated-at note)) "")))))

(defun handle-get-collection-notes (collection-id)
  "Handle GET /api/collections/:id/notes."
  (let ((collection (get-collection-by-id collection-id)))
    (unless collection
      (return-from handle-get-collection-notes
        (json-error-response "Collection not found" :status 404)))
    (let ((notes (get-notes-for-collection collection-id)))
      (setf (hunchentoot:content-type*) "application/json; charset=utf-8")
      (setf (hunchentoot:return-code*) 200)
      (if notes
          (cl-json:encode-json-to-string (mapcar #'encode-note-to-json notes))
          "[]"))))

(defun handle-create-note (collection-id)
  "Handle POST /api/collections/:id/notes."
  (let ((collection (get-collection-by-id collection-id)))
    (unless collection
      (return-from handle-create-note
        (json-error-response "Collection not found" :status 404)))
    (let ((body (read-json-body)))
      (unless body
        (return-from handle-create-note
          (json-error-response "Invalid JSON body")))
      (let ((title (or (cdr (assoc :title body)) "Untitled"))
            (content (or (cdr (assoc :content body)) "")))
        (let ((id (create-note collection-id title content)))
          (let ((note (get-note-by-id id)))
            (json-response (encode-note-to-json note) :status 201)))))))

(defun handle-update-note (id)
  "Handle PUT /api/notes/:id."
  (let ((note (get-note-by-id id)))
    (unless note
      (return-from handle-update-note
        (json-error-response "Note not found" :status 404)))
    (let ((body (read-json-body)))
      (unless body
        (return-from handle-update-note
          (json-error-response "Invalid JSON body")))
      (let ((title (or (cdr (assoc :title body)) (cdr (assoc :title note))))
            (content (if (assoc :content body)
                         (cdr (assoc :content body))
                         (cdr (assoc :content note)))))
        (let ((updated (update-note id title content)))
          (json-response (encode-note-to-json updated)))))))

(defun handle-delete-note (id)
  "Handle DELETE /api/notes/:id."
  (let ((note (get-note-by-id id)))
    (unless note
      (return-from handle-delete-note
        (json-error-response "Note not found" :status 404)))
    (delete-note id)
    (json-response (list (cons :message "Note deleted")))))

;;; ----- Macro Handlers -----

(defun encode-macro-to-json (macro-alist)
  "Encode a macro alist to JSON."
  (when macro-alist
    (list (cons :id (cdr (assoc :id macro-alist)))
          (cons :name (or (cdr (assoc :name macro-alist)) ""))
          (cons :description (or (cdr (assoc :description macro-alist)) ""))
          (cons :code (or (cdr (assoc :code macro-alist)) ""))
          (cons :created-at (or (cdr (assoc :created-at macro-alist)) ""))
          (cons :updated-at (or (cdr (assoc :updated-at macro-alist)) "")))))

(defun handle-get-macros ()
  "Handle GET /api/macros."
  (let ((macros (get-all-macros)))
    (setf (hunchentoot:content-type*) "application/json; charset=utf-8")
    (setf (hunchentoot:return-code*) 200)
    (if macros
        (cl-json:encode-json-to-string (mapcar #'encode-macro-to-json macros))
        "[]")))

(defun handle-create-macro ()
  "Handle POST /api/macros."
  (let ((body (read-json-body)))
    (unless body
      (return-from handle-create-macro
        (json-error-response "Invalid JSON body")))
    (let ((name (cdr (assoc :name body)))
          (description (or (cdr (assoc :description body)) ""))
          (code (cdr (assoc :code body))))
      (unless (and name (not (string= name "")))
        (return-from handle-create-macro
          (json-error-response "Name is required")))
      (unless (and code (not (string= code "")))
        (return-from handle-create-macro
          (json-error-response "Code is required")))
      (let ((id (create-macro name description code)))
        (let ((m (get-macro-by-id id)))
          (json-response (encode-macro-to-json m) :status 201))))))

(defun handle-update-macro (id)
  "Handle PUT /api/macros/:id."
  (let ((m (get-macro-by-id id)))
    (unless m
      (return-from handle-update-macro
        (json-error-response "Macro not found" :status 404)))
    (let ((body (read-json-body)))
      (unless body
        (return-from handle-update-macro
          (json-error-response "Invalid JSON body")))
      (let ((name (or (cdr (assoc :name body)) (cdr (assoc :name m))))
            (description (or (cdr (assoc :description body)) (cdr (assoc :description m))))
            (code (or (cdr (assoc :code body)) (cdr (assoc :code m)))))
        (let ((updated (update-macro id name description code)))
          (json-response (encode-macro-to-json updated)))))))

(defun handle-delete-macro (id)
  "Handle DELETE /api/macros/:id."
  (let ((m (get-macro-by-id id)))
    (unless m
      (return-from handle-delete-macro
        (json-error-response "Macro not found" :status 404)))
    (delete-macro id)
    (json-response (list (cons :message "Macro deleted")))))

(defun handle-run-macro ()
  "Handle POST /api/macros/run. Execute Lisp code and return the result."
  (let ((body (read-json-body)))
    (unless body
      (return-from handle-run-macro
        (json-error-response "Invalid JSON body")))
    (let ((code (cdr (assoc :code body))))
      (unless (and code (not (string= code "")))
        (return-from handle-run-macro
          (json-error-response "Code is required")))
      (multiple-value-bind (result error-msg raw-value)
          (eval-user-macro code)
        (if error-msg
            (json-response (list (cons :success :false)
                                 (cons :error error-msg)))
            ;; Check if raw-value is a list of paper alists
            (if (and (listp raw-value)
                     (consp (car raw-value))
                     (assoc :id (car raw-value))
                     (assoc :title (car raw-value)))
                ;; Return structured paper list
                (json-response (list (cons :success t)
                                     (cons :result (or result "nil"))
                                     (cons :type "papers")
                                     (cons :paper-ids (mapcar (lambda (p) (cdr (assoc :id p))) raw-value))))
                (json-response (list (cons :success t)
                                     (cons :result (or result "nil"))))))))))

;;; ----- Annotation Handlers -----

(defun encode-annotation-to-json (ann)
  "Encode an annotation alist for JSON response."
  (when ann
    (list (cons :id (cdr (assoc :id ann)))
          (cons :paper-id (cdr (assoc :paper-id ann)))
          (cons :page (cdr (assoc :page ann)))
          (cons :content (or (cdr (assoc :content ann)) ""))
          (cons :highlight-text (or (cdr (assoc :highlight-text ann)) ""))
          (cons :position-x (or (cdr (assoc :position-x ann)) 0))
          (cons :position-y (or (cdr (assoc :position-y ann)) 0))
          (cons :color (or (cdr (assoc :color ann)) "yellow"))
          (cons :created-at (or (cdr (assoc :created-at ann)) "")))))

(defun handle-get-annotations (paper-id)
  "Handle GET /api/papers/:id/annotations."
  (let ((annotations (get-annotations-for-paper paper-id)))
    (json-response (mapcar #'encode-annotation-to-json annotations))))

(defun handle-create-annotation (paper-id)
  "Handle POST /api/papers/:id/annotations."
  (let ((body (read-json-body)))
    (unless body
      (return-from handle-create-annotation
        (json-error-response "Invalid JSON body")))
    (let ((page (cdr (assoc :page body)))
          (content (cdr (assoc :content body)))
          (highlight-text (cdr (assoc :highlight-text body)))
          (position-x (cdr (assoc :position-x body)))
          (position-y (cdr (assoc :position-y body)))
          (color (cdr (assoc :color body))))
      (unless page
        (return-from handle-create-annotation
          (json-error-response "Page number is required")))
      (let ((ann (create-annotation paper-id page (or content "")
                                    :highlight-text highlight-text
                                    :position-x position-x
                                    :position-y position-y
                                    :color color)))
        (json-response (encode-annotation-to-json ann) :status 201)))))

(defun handle-update-annotation (id)
  "Handle PUT /api/annotations/:id."
  (let ((body (read-json-body)))
    (unless body
      (return-from handle-update-annotation
        (json-error-response "Invalid JSON body")))
    (let ((content (cdr (assoc :content body)))
          (color (cdr (assoc :color body))))
      (let ((ann (update-annotation id content :color color)))
        (if ann
            (json-response (encode-annotation-to-json ann))
            (json-error-response "Annotation not found" :status 404))))))

(defun handle-delete-annotation (id)
  "Handle DELETE /api/annotations/:id."
  (delete-annotation id)
  (json-response (list (cons :message "Annotation deleted"))))

;;; ----- Share Handlers -----

(defun encode-share-token-to-json (share)
  "Encode a share-token alist for JSON response."
  (when share
    (list (cons :id (cdr (assoc :id share)))
          (cons :token (cdr (assoc :token share)))
          (cons :collection-id (cdr (assoc :collection-id share)))
          (cons :label (or (cdr (assoc :label share)) ""))
          (cons :created-at (or (cdr (assoc :created-at share)) ""))
          (cons :last-accessed-at (cdr (assoc :last-accessed-at share)))
          (cons :expires-at (cdr (assoc :expires-at share)))
          (cons :remote-url (cdr (assoc :remote-url share)))
          (cons :revoked (bool-to-json (cdr (assoc :revoked share)))))))

(defun handle-get-collection-shares (collection-id)
  "Handle GET /api/collections/:id/shares."
  (let ((tokens (get-share-tokens-for-collection collection-id)))
    (if tokens
        (json-response (mapcar #'encode-share-token-to-json tokens))
        (json-response #()))))

(defun handle-create-share (collection-id)
  "Handle POST /api/collections/:id/shares."
  (let* ((body (read-json-body))
         (label (or (cdr (assoc :label body)) "")))
    (let ((token (create-share-token collection-id label)))
      (json-response (encode-share-token-to-json token) :status 201))))

(defun handle-delete-share (id)
  "Handle DELETE /api/shares/:id."
  (delete-share-token id)
  (json-response (list (cons :message "Share token deleted"))))

(defun handle-update-share-remote (id)
  "Handle PUT /api/shares/:id/remote - store remote URL and expiry."
  (let* ((body (read-json-body))
         (remote-url (cdr (assoc :remote-url body)))
         (expires-at (cdr (assoc :expires-at body))))
    (update-share-token-remote id remote-url expires-at)
    (json-response (list (cons :message "Updated")))))

(defun resolve-share-token (token-string)
  "Validate a share token and return the collection-id, or NIL."
  (let ((share (get-share-token-by-token token-string)))
    (when share
      (touch-share-token token-string)
      (cdr (assoc :collection-id share)))))

(defun handle-get-shared-collection (token)
  "Handle GET /api/shared/:token. Returns collection info + papers."
  (let ((collection-id (resolve-share-token token)))
    (unless collection-id
      (return-from handle-get-shared-collection
        (json-error-response "Invalid or revoked share link" :status 404)))
    (let* ((collections (get-all-collections))
           (col (find collection-id collections :key (lambda (c) (cdr (assoc :id c))))))
      (unless col
        (return-from handle-get-shared-collection
          (json-error-response "Collection not found" :status 404)))
      (let ((papers (get-papers-for-collection collection-id)))
        (json-response
         (list (cons :collection
                     (list (cons :id (cdr (assoc :id col)))
                           (cons :name (or (cdr (assoc :name col)) ""))
                           (cons :description (or (cdr (assoc :description col)) ""))))
               (cons :papers (mapcar #'encode-paper-to-json papers))))))))

(defun handle-get-shared-papers (token)
  "Handle GET /api/shared/:token/papers."
  (let ((collection-id (resolve-share-token token)))
    (unless collection-id
      (return-from handle-get-shared-papers
        (json-error-response "Invalid or revoked share link" :status 404)))
    (let* ((search (hunchentoot:get-parameter "search"))
           (sort (hunchentoot:get-parameter "sort"))
           (papers (get-papers-for-collection collection-id :search search :sort sort)))
      (if papers
          (json-response (mapcar #'encode-paper-to-json papers))
          (json-response #())))))

(defun handle-add-shared-paper (token)
  "Handle POST /api/shared/:token/papers. Add a paper by URL to the shared collection."
  (let ((collection-id (resolve-share-token token)))
    (unless collection-id
      (return-from handle-add-shared-paper
        (json-error-response "Invalid or revoked share link" :status 404)))
    (let* ((body (read-json-body))
           (url (cdr (assoc :url body))))
      (unless (and url (not (string= url "")))
        (return-from handle-add-shared-paper
          (json-error-response "URL is required")))
      (let ((paper (add-paper url :collection-id collection-id)))
        (json-response (encode-paper-to-json paper) :status 201)))))

(defun handle-update-shared-paper (token paper-id)
  "Handle PUT /api/shared/:token/papers/:id."
  (let ((collection-id (resolve-share-token token)))
    (unless collection-id
      (return-from handle-update-shared-paper
        (json-error-response "Invalid or revoked share link" :status 404)))
    (let ((in-collection (member paper-id
                                 (mapcar (lambda (p) (cdr (assoc :id p)))
                                         (get-papers-for-collection collection-id)))))
      (unless in-collection
        (return-from handle-update-shared-paper
          (json-error-response "Paper not in this collection" :status 403))))
    (handle-update-paper paper-id)))

(defun handle-delete-shared-paper (token paper-id)
  "Handle DELETE /api/shared/:token/papers/:id."
  (let ((collection-id (resolve-share-token token)))
    (unless collection-id
      (return-from handle-delete-shared-paper
        (json-error-response "Invalid or revoked share link" :status 404)))
    (let ((in-collection (member paper-id
                                 (mapcar (lambda (p) (cdr (assoc :id p)))
                                         (get-papers-for-collection collection-id)))))
      (unless in-collection
        (return-from handle-delete-shared-paper
          (json-error-response "Paper not in this collection" :status 403))))
    (handle-delete-paper paper-id)))
