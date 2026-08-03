(in-package #:research-papers)

(defparameter *openai-api-url* "https://api.openai.com/v1/chat/completions")

(defun generate-summary (title abstract &optional url)
  "Generate a 3-5 sentence summary using OpenAI API. Returns the summary string or NIL on failure."
  (let ((api-key (get-setting :openai-api-key))
        (model (or (get-setting :gpt-model) "gpt-5.6-luna")))
    (when (or (null api-key) (string= api-key ""))
      (format t "~&[gpt] No API key configured~%")
      (return-from generate-summary nil))
    (let* ((prompt (if (and abstract (not (string= abstract "")) (> (length abstract) 50))
                       (format nil "Please provide a concise 3-5 sentence summary of the following research paper.~%~%Title: ~a~%~%Abstract/Content: ~a"
                               (or title "Unknown")
                               abstract)
                       (format nil "Please provide a concise 3-5 sentence summary of the following research paper. ~
Use the URL and title to identify the paper and summarize its key contributions.~%~%URL: ~a~%Title: ~a~%~%Abstract: ~a"
                               (or url "")
                               (or title "Unknown")
                               (or abstract "No abstract available"))))
           (request-body
             (let ((cl-json:*json-identifier-name-to-lisp* #'identity)
                   (cl-json:*lisp-identifier-name-to-json* #'identity))
               (cl-json:encode-json-to-string
                `(("model" . ,model)
                  ("messages" . ((("role" . "user")
                                  ("content" . ,prompt))))
                  ("max_completion_tokens" . 2000))))))
      (handler-case
          (multiple-value-bind (body status)
              (dex:post *openai-api-url*
                :content request-body
                :headers `(("Content-Type" . "application/json")
                           ("Authorization" . ,(concatenate 'string "Bearer " api-key)))
                :connect-timeout 30
                :read-timeout 60
                :force-string t)
            (if (= status 200)
                (let* ((response (cl-json:decode-json-from-string body))
                       (choices (cdr (assoc :choices response)))
                       (first-choice (first choices))
                       (message (cdr (assoc :message first-choice)))
                       (content (cdr (assoc :content message))))
                  content)
                (progn
                  (format t "~&[gpt] API returned status ~a: ~a~%" status body)
                  nil)))
        (error (e)
          (format t "~&[gpt] Error calling OpenAI API: ~a~%" e)
          nil)))))

(defun should-use-gpt-p ()
  "Check if GPT should be used based on settings."
  (and (get-setting :use-gpt)
       (let ((key (get-setting :openai-api-key)))
         (and key (not (string= key ""))))))
