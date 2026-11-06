(in-package #:research-papers)

;;; Macro evaluation environment.
;;; User macros are Common Lisp expressions with a curated set of
;;; paper/collection operations bound in. They are NOT sandboxed: EVAL runs
;;; any form, including filesystem and network access. This is only safe
;;; because the API accepts requests from the PaperVault app alone (see the
;;; origin check in api.lisp).

(defparameter *macro-allowed-symbols*
  '(;; Core Lisp
    + - * / mod = /= < > <= >= and or not if when unless cond let let* progn
    lambda funcall apply mapcar remove-if remove-if-not filter map count
    length nth first second third rest last append cons list reverse
    sort stable-sort string= string< string> string-equal
    concatenate format subseq search position find
    parse-integer read-from-string prin1-to-string
    numberp stringp listp null symbolp
    assoc cdr car cadr caar cddr aref
    loop dotimes dolist do
    values multiple-value-bind
    ;; String operations
    str:trim str:contains? str:starts-with? str:ends-with?
    str:downcase str:upcase str:split str:join str:replace-all
    cl-ppcre:scan cl-ppcre:regex-replace cl-ppcre:regex-replace-all
    cl-ppcre:split cl-ppcre:scan-to-strings)
  "Symbols intended for macros. Not enforced yet: EVAL-USER-MACRO evaluates any form.")

(defparameter *macro-package* nil
  "The sandbox package for macro evaluation.")

(defun ensure-macro-package ()
  "Create the PAPERVAULT-MACROS package if needed."
  (unless (and *macro-package* (find-package :papervault-macros))
    (when (find-package :papervault-macros)
      (delete-package :papervault-macros))
    (setf *macro-package* (make-package :papervault-macros :use '(:cl)))))

(defun macro-get-all-papers (&key search flagged starred service collection)
  "Get papers, optionally filtered. Available in macros as (papers ...)."
  (let ((all (get-all-papers :search search :service service)))
    (when flagged
      (setf all (remove-if-not (lambda (p) (cdr (assoc :flagged p))) all)))
    (when starred
      (setf all (remove-if-not (lambda (p) (cdr (assoc :starred p))) all)))
    (when collection
      (let ((col-papers (get-papers-for-collection collection)))
        (let ((col-ids (mapcar (lambda (p) (cdr (assoc :id p))) col-papers)))
          (setf all (remove-if-not (lambda (p) (member (cdr (assoc :id p)) col-ids)) all)))))
    all))

(defun macro-get-paper (id)
  "Get a single paper by ID."
  (get-paper-by-id id))

(defun macro-paper-field (paper field)
  "Get a field from a paper alist. FIELD is a keyword like :title, :url, etc."
  (cdr (assoc field paper)))

(defun macro-flag-paper (id &optional (value t))
  "Flag or unflag a paper."
  (update-paper id (list (cons "flagged" (if value 1 0))))
  (format nil "Paper ~a ~a" id (if value "flagged" "unflagged")))

(defun macro-star-paper (id &optional (value t))
  "Star or unstar a paper."
  (update-paper id (list (cons "starred" (if value 1 0))))
  (format nil "Paper ~a ~a" id (if value "starred" "unstarred")))

(defun macro-set-mininote (id text)
  "Set the mininote for a paper."
  (update-paper id (list (cons "mininote" (or text ""))))
  (format nil "Mininote set for paper ~a" id))

(defun macro-move-to-collection (paper-id collection-id)
  "Add a paper to a collection."
  (add-paper-to-collection paper-id collection-id)
  (format nil "Paper ~a added to collection ~a" paper-id collection-id))

(defun macro-remove-from-collection (paper-id collection-id)
  "Remove a paper from a collection."
  (remove-paper-from-collection paper-id collection-id)
  (format nil "Paper ~a removed from collection ~a" paper-id collection-id))

(defun macro-get-collections ()
  "Get all collections."
  (get-all-collections))

(defun macro-get-collection-papers (collection-id)
  "Get papers in a collection."
  (get-papers-for-collection collection-id))

(defun macro-count-papers (&key search flagged starred service)
  "Count papers matching criteria."
  (length (macro-get-all-papers :search search :flagged flagged :starred starred :service service)))

(defun macro-papers-without-summary ()
  "Get papers that have no AI summary."
  (remove-if (lambda (p)
               (let ((s (cdr (assoc :summary p))))
                 (and s (not (string= s "")))))
             (get-all-papers)))

(defun macro-papers-by-service ()
  "Group papers by service, return alist of (service . count)."
  (let ((papers (get-all-papers))
        (counts '()))
    (dolist (p papers)
      (let* ((service (or (cdr (assoc :service-name p)) "unknown"))
             (entry (assoc service counts :test #'string=)))
        (if entry
            (incf (cdr entry))
            (push (cons service 1) counts))))
    (sort counts #'> :key #'cdr)))

(defun macro-recent-papers (&optional (days 7))
  "Get papers added in the last N days."
  (let* ((now (local-time:now))
         (cutoff (local-time:format-timestring nil
                   (local-time:timestamp- now days :day)
                   :format '(:year "-" (:month 2) "-" (:day 2))))
         (all (get-all-papers)))
    (remove-if (lambda (p)
                 (string< (or (cdr (assoc :date-added p)) "") cutoff))
               all)))

(defun macro-bulk-flag (paper-ids)
  "Flag multiple papers by their IDs."
  (dolist (id paper-ids)
    (macro-flag-paper id t))
  (format nil "Flagged ~a papers" (length paper-ids)))

(defun macro-bulk-move (paper-ids collection-id)
  "Move multiple papers to a collection."
  (dolist (id paper-ids)
    (macro-move-to-collection id collection-id))
  (format nil "Moved ~a papers to collection ~a" (length paper-ids) collection-id))

(defun eval-user-macro (code-string)
  "Evaluate a user macro in a sandboxed environment. Returns (values result-string error-string raw-value)."
  (ensure-macro-package)
  (handler-case
      (let* ((*package* *macro-package*)
             (*read-eval* nil))
        ;; Bind the API functions in the sandbox
        (let ((bindings
                `((papers . ,#'macro-get-all-papers)
                  (paper . ,#'macro-get-paper)
                  (field . ,#'macro-paper-field)
                  (flag! . ,#'macro-flag-paper)
                  (star! . ,#'macro-star-paper)
                  (mininote! . ,#'macro-set-mininote)
                  (move! . ,#'macro-move-to-collection)
                  (remove-from! . ,#'macro-remove-from-collection)
                  (collections . ,#'macro-get-collections)
                  (collection-papers . ,#'macro-get-collection-papers)
                  (count-papers . ,#'macro-count-papers)
                  (no-summary . ,#'macro-papers-without-summary)
                  (by-service . ,#'macro-papers-by-service)
                  (recent . ,#'macro-recent-papers)
                  (bulk-flag! . ,#'macro-bulk-flag)
                  (bulk-move! . ,#'macro-bulk-move))))
          ;; Import bindings into the macro package
          (dolist (b bindings)
            (let ((sym (intern (string-upcase (symbol-name (car b))) *macro-package*)))
              (setf (symbol-function sym) (cdr b))))
          ;; Parse and eval
          (let* ((*package* *macro-package*)
                 (form (let ((*read-eval* nil))
                         (read-from-string code-string)))
                 (result (eval form))
                 (output (cond
                           ((null result) "nil")
                           ((stringp result) result)
                           ((listp result)
                            (with-output-to-string (s)
                              (format-macro-result result s)))
                           (t (prin1-to-string result)))))
            (values output nil result))))
    (error (e)
      (values nil (format nil "Error: ~a" e) nil))))

(defun format-macro-result (result stream)
  "Format a macro result for display."
  (cond
    ((and (consp result) (consp (car result)) (assoc :id (car result)))
     ;; List of paper alists — format as summary
     (format stream "~a result~:p:~%" (length result))
     (dolist (p result)
       (format stream "  [~a] ~a~%" (cdr (assoc :id p)) (or (cdr (assoc :title p)) "(untitled)"))))
    ((and (consp result) (consp (car result)) (stringp (caar result)))
     ;; Alist of (string . number) — format as table
     (dolist (entry result)
       (format stream "  ~a: ~a~%" (car entry) (cdr entry))))
    (t
     (format stream "~s" result))))
