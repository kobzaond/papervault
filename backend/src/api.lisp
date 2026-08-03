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

;;; ----- CORS Middleware -----

(defun set-cors-headers ()
  "Set CORS headers for all responses."
  (setf (hunchentoot:header-out "Access-Control-Allow-Origin") "*")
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
  (set-cors-headers)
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
                       (cdr (assoc :use-gpt body)))))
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
          (let ((id (insert-paper url title abstract service-name favicon-url nil nil)))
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

;;; ----- Collection Handlers -----

(defun encode-collection-to-json (collection)
  "Encode a collection alist to JSON."
  (when collection
    (list (cons :id (cdr (assoc :id collection)))
          (cons :name (or (cdr (assoc :name collection)) ""))
          (cons :description (or (cdr (assoc :description collection)) ""))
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
          (description (or (cdr (assoc :description body)) "")))
      (unless (and name (not (string= name "")))
        (return-from handle-create-collection
          (json-error-response "Name is required")))
      (let ((id (create-collection name description)))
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
