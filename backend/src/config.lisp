(in-package #:research-papers)

(defparameter *config-directory*
  (merge-pathnames ".config/research-papers/"
                   (user-homedir-pathname)))

(defparameter *config-file*
  (merge-pathnames "config.lisp" *config-directory*))

(defparameter *default-settings*
  '((:openai-api-key . "")
    (:use-gpt . t)
    (:gpt-model . "gpt-5.6-luna")))

(defun ensure-config-directory ()
  "Create the config directory if it does not exist."
  (ensure-directories-exist *config-file*))

(defun load-settings ()
  "Load settings from the config file. Returns an alist."
  (ensure-config-directory)
  (if (probe-file *config-file*)
      (handler-case
          (with-open-file (stream *config-file* :direction :input)
            (read stream))
        (error ()
          (copy-alist *default-settings*)))
      (copy-alist *default-settings*)))

(defun save-settings (settings)
  "Save settings alist to the config file."
  (ensure-config-directory)
  (with-open-file (stream *config-file*
                          :direction :output
                          :if-exists :supersede
                          :if-does-not-exist :create)
    (let ((*print-pretty* t))
      (print settings stream)))
  settings)

(defun get-setting (key)
  "Get a single setting value by key."
  (let ((settings (load-settings)))
    (cdr (assoc key settings))))

(defun update-settings (new-values)
  "Update settings with new values (an alist). Merges with existing settings."
  (let ((settings (load-settings)))
    (loop for (key . value) in new-values
          do (let ((existing (assoc key settings)))
               (if existing
                   (setf (cdr existing) value)
                   (push (cons key value) settings))))
    (save-settings settings)))

(defun settings-to-json-alist ()
  "Convert settings to a JSON-friendly alist with camelCase keys."
  (let ((settings (load-settings)))
    (list (cons :openai-api-key (or (cdr (assoc :openai-api-key settings)) ""))
          (cons :use-gpt (if (cdr (assoc :use-gpt settings)) t :false))  ;; :false encodes to JSON false
          (cons :gpt-model (or (cdr (assoc :gpt-model settings)) "gpt-5.6-luna")))))

(defun json-to-settings-alist (json-alist)
  "Convert a JSON-decoded alist to internal settings format.
Handles both camelCase (openaiApiKey -> :openai-api-key) and
snake_case (openai_api_key -> :openai--api--key) from the frontend."
  (let ((result '()))
    (let ((api-key (or (cdr (assoc :openai-api-key json-alist))
                       (cdr (assoc :openai--api--key json-alist)))))
      (when api-key
        (push (cons :openai-api-key api-key) result)))
    (let ((use-gpt (or (assoc :use-gpt json-alist)
                       (assoc :use--gpt json-alist))))
      (when use-gpt
        (push (cons :use-gpt (cdr use-gpt)) result)))
    (let ((gpt-model (or (cdr (assoc :gpt-model json-alist))
                         (cdr (assoc :gpt--model json-alist)))))
      (when gpt-model
        (push (cons :gpt-model gpt-model) result)))
    result))
