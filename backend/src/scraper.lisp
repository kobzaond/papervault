(in-package #:research-papers)

(defun fetch-url-content (url)
  "Fetch the HTML content of a URL. Returns the body as a string, or NIL on error."
  (handler-case
      (multiple-value-bind (body status)
          (dex:get url :headers '(("User-Agent" . "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")
                                   ("Accept" . "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
                                   ("Accept-Language" . "en-US,en;q=0.9"))
                       :connect-timeout 10
                       :read-timeout 15
                       :force-string t
                       :max-redirects 5)
        (if (= status 200)
            body
            (progn
              (format t "~&[scraper] HTTP ~a for ~a~%" status url)
              nil)))
    (error (e)
      (format t "~&[scraper] Error fetching ~a: ~a~%" url e)
      nil)))

(defun parse-html (html-string)
  "Parse an HTML string into a Plump DOM."
  (handler-case
      (plump:parse html-string)
    (error (e)
      (format t "~&[scraper] Parse error: ~a~%" e)
      nil)))

(defun ensure-vector (x)
  "Ensure X is a vector. If it's a list, coerce to vector."
  (if (listp x) (coerce x 'vector) x))

(defun extract-meta-content (doc name &key (attribute "name"))
  "Extract content from a meta tag by name or property attribute."
  (let ((metas (ensure-vector (plump:get-elements-by-tag-name doc "meta"))))
    (loop for meta across metas
          when (let ((attr-val (plump:attribute meta attribute)))
                 (and attr-val (string-equal attr-val name)))
            return (plump:attribute meta "content"))))

(defun extract-title (doc)
  "Extract title from citation_title, og:title, arxiv h1.title, meta title, or <title> tag."
  (or (extract-meta-content doc "citation_title" :attribute "name")
      (extract-meta-content doc "og:title" :attribute "property")
      ;; arxiv-specific: h1 with class "title"
      (let ((h1s (find-elements-by-class-or-id doc "h1" "(?i)title")))
        (when h1s
          (let ((text (str:trim (plump:text (first h1s)))))
            ;; Strip "Title:" prefix that arxiv adds
            (when (and text (> (length text) 0))
              (cl-ppcre:regex-replace "^\\s*Title:\\s*" text "")))))
      (extract-meta-content doc "title" :attribute "name")
      (let ((titles (ensure-vector (plump:get-elements-by-tag-name doc "title"))))
        (when (> (length titles) 0)
          (let ((title-el (aref titles 0)))
            (plump:text title-el))))))

(defun extract-text-from-element (el)
  "Get clean text from a DOM element, trimmed."
  (handler-case
      (let ((text (str:trim (plump:text el))))
        (when (and text (> (length text) 10))
          text))
    (error () nil)))

(defun find-elements-by-class-or-id (doc tag-name pattern)
  "Find elements of TAG-NAME whose class or id matches PATTERN regex."
  (let ((all (ensure-vector (plump:get-elements-by-tag-name doc tag-name))))
    (loop for el across all
          for class-attr = (plump:attribute el "class")
          for id-attr = (plump:attribute el "id")
          when (or (and class-attr (cl-ppcre:scan pattern class-attr))
                   (and id-attr (cl-ppcre:scan pattern id-attr)))
            collect el)))

(defun extract-article-body (doc)
  "Extract the first several paragraphs from the main article content."
  (let ((containers (append
                     (find-elements-by-class-or-id doc "div" "(?i)(article|post|entry|content|body)")
                     (coerce (ensure-vector (plump:get-elements-by-tag-name doc "article")) 'list))))
    (dolist (container containers)
      (let ((paragraphs (ensure-vector (plump:get-elements-by-tag-name container "p"))))
        (when (> (length paragraphs) 0)
          (let ((texts '())
                (total-len 0))
            (loop for p across paragraphs
                  for text = (extract-text-from-element p)
                  while (< total-len 2000)
                  when (and text (> (length text) 30))
                    do (push text texts)
                       (incf total-len (length text)))
            (when texts
              (return (str:trim (format nil "~{~a~^ ~}" (nreverse texts)))))))))))

(defun extract-abstract (doc)
  "Extract abstract/intro content. Prefers longer, more informative sources."
  (let ((citation-abstract (extract-meta-content doc "citation_abstract" :attribute "name"))
        (abstract-divs (find-elements-by-class-or-id doc "div" "(?i)abstract"))
        (abstract-sections (find-elements-by-class-or-id doc "section" "(?i)abstract"))
        (abstract-blockquotes (find-elements-by-class-or-id doc "blockquote" "(?i)abstract"))
        (og-desc (extract-meta-content doc "og:description" :attribute "property"))
        (meta-desc (extract-meta-content doc "description" :attribute "name")))
    ;; Prefer sources in order of likely completeness
    (let ((best nil))
      ;; 1. citation_abstract meta tag (academic papers)
      (when (and citation-abstract (> (length citation-abstract) (length (or best ""))))
        (setf best citation-abstract))
      ;; 2. Div/section/blockquote with 'abstract' in class/id (blockquote covers arxiv)
      (dolist (el (append abstract-divs abstract-sections abstract-blockquotes))
        (let ((text (extract-text-from-element el)))
          (when text
            ;; Strip "Abstract:" or "Abstract." prefix (common on arxiv)
            (setf text (cl-ppcre:regex-replace "^\\s*Abstract[.:!]?\\s*" text ""))
            (setf text (str:trim text)))
          (when (and text (> (length text) 10) (> (length text) (length (or best ""))))
            (setf best text))))
      ;; 3. Article body paragraphs (for blog posts, substacks, etc.)
      (let ((body-text (extract-article-body doc)))
        (when (and body-text (> (length body-text) (length (or best ""))))
          (setf best body-text)))
      ;; 4. Fall back to og:description or meta description
      (unless (and best (> (length best) 100))
        (let ((desc (or og-desc meta-desc)))
          (when (and desc (> (length desc) (length (or best ""))))
            (setf best desc))))
      ;; Truncate if excessively long
      (when (and best (> (length best) 3000))
        (setf best (subseq best 0 3000)))
      best)))

(defun extract-favicon (doc url)
  "Extract favicon URL from link tags or fall back to /favicon.ico."
  (let ((links (ensure-vector (plump:get-elements-by-tag-name doc "link")))
        (base-url (extract-base-url url)))
    (or (loop for link across links
              for rel = (plump:attribute link "rel")
              when (and rel (cl-ppcre:scan "(?i)icon" rel))
                return (let ((href (plump:attribute link "href")))
                         (when href
                           (resolve-url href base-url))))
        (concatenate 'string base-url "/favicon.ico"))))

(defun extract-base-url (url)
  "Extract the base URL (scheme + host) from a full URL."
  (cl-ppcre:register-groups-bind (base)
      ("^(https?://[^/]+)" url)
    base))

(defun extract-hostname (url)
  "Extract the hostname from a URL for use as service_name."
  (cl-ppcre:register-groups-bind (hostname)
      ("^https?://(?:www\\.)?([^/:]+)" url)
    hostname))

(defun resolve-url (href base-url)
  "Resolve a potentially relative URL against the base URL."
  (cond
    ((cl-ppcre:scan "^https?://" href) href)
    ((cl-ppcre:scan "^//" href) (concatenate 'string "https:" href))
    ((cl-ppcre:scan "^/" href) (concatenate 'string base-url href))
    (t (concatenate 'string base-url "/" href))))

(defun extract-doi-from-url (url)
  "Extract a DOI from various URL formats. Returns DOI string or NIL."
  (or (cl-ppcre:register-groups-bind (d)
          ("doi\\.org/(10\\.[^\\s?#]+)" url) d)
      (cl-ppcre:register-groups-bind (d)
          ("ieeexplore\\.ieee\\.org/document/(\\d+)" url)
        (ignore-errors
          (multiple-value-bind (body status)
              (dex:get (format nil "https://ieeexplore.ieee.org/document/~a" d)
                :headers '(("User-Agent" . "Mozilla/5.0"))
                :connect-timeout 10 :read-timeout 10
                :force-string t :max-redirects 5)
            (when (= status 200)
              (cl-ppcre:register-groups-bind (doi)
                  ("\"doi\":\"(10\\.[^\"]+)\"" body)
                doi)))))
      (cl-ppcre:register-groups-bind (d)
          ("dl\\.acm\\.org/doi/(?:abs/|pdf/|full/)?(10\\.[^\\s?#]+)" url) d)
      (cl-ppcre:register-groups-bind (d)
          ("link\\.springer\\.com/(?:article|chapter)/(10\\.[^\\s?#]+)" url) d)
      (cl-ppcre:register-groups-bind (d)
          ("nature\\.com/articles/([^\\s?#]+)" url)
        (format nil "10.1038/~a" d))
      (cl-ppcre:register-groups-bind (d)
          ("ojs\\.aaai\\.org/index\\.php/\\w+/article/view/(\\d+)" url)
        (ignore-errors
          (multiple-value-bind (body status)
              (dex:get url
                :headers '(("User-Agent" . "Mozilla/5.0"))
                :connect-timeout 10 :read-timeout 10
                :force-string t :max-redirects 5)
            (when (= status 200)
              (cl-ppcre:register-groups-bind (doi)
                  ("citation_doi[^>]*content=\"(10\\.[^\"]+)\"" body)
                doi)))))))

(defun fetch-bibtex-via-doi (doi)
  "Fetch BibTeX via DOI content negotiation. Returns BibTeX string or NIL."
  (when doi
    (let ((doi-url (format nil "https://doi.org/~a" doi)))
      (handler-case
          (multiple-value-bind (body status)
              (dex:get doi-url
                :headers '(("Accept" . "application/x-bibtex")
                            ("User-Agent" . "Mozilla/5.0"))
                :connect-timeout 10 :read-timeout 10
                :force-string t :max-redirects 5)
            (when (and (= status 200) body (cl-ppcre:scan "@" body))
              (str:trim body)))
        (error () nil)))))

(defun fetch-bibtex-for-url (url)
  "Fetch BibTeX citation for a paper URL from known sources.
Returns the BibTeX string or NIL if not available."
  (handler-case
      (cond
        ;; arXiv
        ((cl-ppcre:scan "arxiv\\.org" url)
         (let ((arxiv-id (or (cl-ppcre:register-groups-bind (id)
                                 ("arxiv\\.org/(?:abs|pdf)/([\\d.]+)" url)
                               id)
                             (cl-ppcre:register-groups-bind (id)
                                 ("arxiv\\.org/(?:abs|pdf)/(\\S+?)(?:\\.pdf)?$" url)
                               id))))
           (when arxiv-id
             (let ((bibtex-url (format nil "https://arxiv.org/bibtex/~a" arxiv-id)))
               (multiple-value-bind (body status)
                   (dex:get bibtex-url
                     :headers '(("User-Agent" . "Mozilla/5.0"))
                     :connect-timeout 10 :read-timeout 10
                     :force-string t :max-redirects 3)
                 (when (and (= status 200) body (cl-ppcre:scan "@" body))
                   (str:trim body)))))))
        ;; ACL Anthology
        ((cl-ppcre:scan "aclanthology\\.org" url)
         (let ((acl-id (cl-ppcre:register-groups-bind (id)
                           ("aclanthology\\.org/([^/]+?)/?$" url)
                         id)))
           (when acl-id
             (let ((bib-url (format nil "https://aclanthology.org/~a.bib" acl-id)))
               (multiple-value-bind (body status)
                   (dex:get bib-url
                     :headers '(("User-Agent" . "Mozilla/5.0"))
                     :connect-timeout 10 :read-timeout 10
                     :force-string t :max-redirects 3)
                 (when (and (= status 200) body (cl-ppcre:scan "@" body))
                   (str:trim body)))))))
        ;; OpenReview
        ((cl-ppcre:scan "openreview\\.net" url)
         (let ((or-id (cl-ppcre:register-groups-bind (id)
                          ("openreview\\.net/(?:forum|pdf)\\?id=([^\\s&#]+)" url)
                        id)))
           (when or-id
             (let ((api-url (format nil "https://api2.openreview.net/notes?id=~a" or-id)))
               (handler-case
                   (multiple-value-bind (body status)
                       (dex:get api-url
                         :headers '(("User-Agent" . "Mozilla/5.0"))
                         :connect-timeout 10 :read-timeout 10
                         :force-string t :max-redirects 3)
                     (when (= status 200)
                       (let* ((json (cl-json:decode-json-from-string body))
                              (notes (cdr (assoc :notes json)))
                              (note (first notes))
                              (content (cdr (assoc :content note))))
                         (when content
                           (let ((title (or (cdr (assoc :title content)) ""))
                                 (authors (cdr (assoc :authors content)))
                                 (venue (or (cdr (assoc :venue content)) ""))
                                 (year (or (cl-ppcre:register-groups-bind (y)
                                               ("(\\d{4})" (or venue "")) y) "")))
                             (format nil "@inproceedings{~a,~%  title={~a},~%  author={~a},~%  booktitle={~a},~%  year={~a}~%}"
                                     (cl-ppcre:regex-replace-all "[^a-zA-Z0-9]" (subseq (string-downcase title) 0 (min 20 (length title))) "")
                                     title
                                     (if (listp authors) (format nil "~{~a~^ and ~}" authors) (or authors ""))
                                     venue
                                     year))))))
                 (error () nil))))))
        ;; PMLR (proceedings.mlr.press) — ICML, AISTATS, COLT, etc.
        ((cl-ppcre:scan "proceedings\\.mlr\\.press" url)
         (let ((pmlr-match (cl-ppcre:register-groups-bind (vol slug)
                               ("proceedings\\.mlr\\.press/(v\\d+)/([^/]+?)(?:\\.html)?$" url)
                             (list vol slug))))
           (when pmlr-match
             (let ((bib-url (format nil "https://proceedings.mlr.press/~a/~a/~a.bib"
                                    (first pmlr-match) (second pmlr-match) (second pmlr-match))))
               (multiple-value-bind (body status)
                   (dex:get bib-url
                     :headers '(("User-Agent" . "Mozilla/5.0"))
                     :connect-timeout 10 :read-timeout 10
                     :force-string t :max-redirects 3)
                 (when (and (= status 200) body (cl-ppcre:scan "@" body))
                   (str:trim body)))))))
        ;; NeurIPS (papers.nips.cc / papers.neurips.cc)
        ((cl-ppcre:scan "papers\\.(?:nips|neurips)\\.cc" url)
         (let ((neurips-hash (cl-ppcre:register-groups-bind (year hash)
                                 ("papers\\.(?:nips|neurips)\\.cc/paper(?:_files)?/(\\d+)/(?:hash|file)/([a-f0-9]+)" url)
                               (list year hash))))
           (when neurips-hash
             (let ((bib-url (format nil "https://papers.neurips.cc/paper_files/~a/hash/~a-Bibtex.bib"
                                    (first neurips-hash) (second neurips-hash))))
               (multiple-value-bind (body status)
                   (dex:get bib-url
                     :headers '(("User-Agent" . "Mozilla/5.0"))
                     :connect-timeout 10 :read-timeout 10
                     :force-string t :max-redirects 5)
                 (when (and (= status 200) body (cl-ppcre:scan "@" body))
                   (str:trim body)))))))
        ;; JMLR
        ((cl-ppcre:scan "jmlr\\.org" url)
         (let ((jmlr-match (cl-ppcre:register-groups-bind (vol slug)
                               ("jmlr\\.org/papers/(v\\d+)/([^/]+?)(?:\\.html)?$" url)
                             (list vol slug))))
           (when jmlr-match
             (let ((bib-url (format nil "https://jmlr.org/papers/~a/~a/~a.bib"
                                    (first jmlr-match) (second jmlr-match) (second jmlr-match))))
               (multiple-value-bind (body status)
                   (dex:get bib-url
                     :headers '(("User-Agent" . "Mozilla/5.0"))
                     :connect-timeout 10 :read-timeout 10
                     :force-string t :max-redirects 3)
                 (when (and (= status 200) body (cl-ppcre:scan "@" body))
                   (str:trim body)))))))
        ;; ResearchGate — try to extract DOI from page
        ((cl-ppcre:scan "researchgate\\.net" url)
         (let ((doi (ignore-errors
                      (multiple-value-bind (body status)
                          (dex:get url
                            :headers '(("User-Agent" . "Mozilla/5.0"))
                            :connect-timeout 10 :read-timeout 10
                            :force-string t :max-redirects 5)
                        (when (= status 200)
                          (or (cl-ppcre:register-groups-bind (d)
                                  ("citation_doi[^>]*content=\"(10\\.[^\"]+)\"" body) d)
                              (cl-ppcre:register-groups-bind (d)
                                  ("\"doi\":\"(10\\.[^\"]+)\"" body) d)
                              (cl-ppcre:register-groups-bind (d)
                                  ("doi\\.org/(10\\.[^\"\\s<]+)" body) d)))))))
           (when doi (fetch-bibtex-via-doi doi))))
        ;; Semantic Scholar
        ((cl-ppcre:scan "semanticscholar\\.org" url)
         (let ((paper-id (cl-ppcre:register-groups-bind (id)
                             ("semanticscholar\\.org/paper/[^/]*/([a-f0-9]+)" url)
                           id)))
           (when paper-id
             (let ((api-url (format nil "https://api.semanticscholar.org/graph/v1/paper/~a?fields=citationStyles" paper-id)))
               (multiple-value-bind (body status)
                   (dex:get api-url
                     :headers '(("User-Agent" . "Mozilla/5.0"))
                     :connect-timeout 10 :read-timeout 10
                     :force-string t :max-redirects 3)
                 (when (= status 200)
                   (handler-case
                       (let* ((json (cl-json:decode-json-from-string body))
                              (styles (cdr (assoc :citation-styles json)))
                              (bibtex (cdr (assoc :bibtex styles))))
                         (when (and bibtex (cl-ppcre:scan "@" bibtex))
                           (str:trim bibtex)))
                     (error () nil))))))))
        ;; DOI-based (doi.org, nature, ieee, springer, acm, aaai, etc.) — content negotiation
        ((or (cl-ppcre:scan "doi\\.org/" url)
             (cl-ppcre:scan "nature\\.com/" url)
             (cl-ppcre:scan "ieeexplore\\.ieee\\.org/" url)
             (cl-ppcre:scan "link\\.springer\\.com/" url)
             (cl-ppcre:scan "dl\\.acm\\.org/" url)
             (cl-ppcre:scan "ojs\\.aaai\\.org/" url))
         (let ((doi (extract-doi-from-url url)))
           (fetch-bibtex-via-doi doi)))
        ;; Fallback: try to find DOI in the page's meta tags
        (t
         (let ((doi (ignore-errors
                      (multiple-value-bind (body status)
                          (dex:get url
                            :headers '(("User-Agent" . "Mozilla/5.0"))
                            :connect-timeout 10 :read-timeout 10
                            :force-string t :max-redirects 5)
                        (when (= status 200)
                          (or (cl-ppcre:register-groups-bind (d)
                                  ("citation_doi[^>]*content=\"(10\\.[^\"]+)\"" body) d)
                              (cl-ppcre:register-groups-bind (d)
                                  ("\"doi\":\"(10\\.[^\"]+)\"" body) d)
                              (cl-ppcre:register-groups-bind (d)
                                  ("doi\\.org/(10\\.[^\"\\s<]+)" body) d)))))))
           (when doi (fetch-bibtex-via-doi doi)))))
    (error (e)
      (format t "~&[scraper] BibTeX fetch error for ~a: ~a~%" url e)
      nil)))

(defun pdf-url-to-abstract-url (url)
  "Convert a PDF URL to its corresponding abstract/landing page URL."
  (cond
    ;; arxiv.org/pdf/XXXX -> arxiv.org/abs/XXXX
    ((cl-ppcre:scan "arxiv\\.org/pdf/" url)
     (cl-ppcre:regex-replace "/pdf/" url "/abs/"))
    ;; OpenReview /pdf?id=X -> /forum?id=X
    ((cl-ppcre:scan "openreview\\.net/pdf\\?id=" url)
     (cl-ppcre:regex-replace "/pdf\\?id=" url "/forum?id="))
    ;; ACL Anthology .pdf -> without .pdf
    ((cl-ppcre:scan "aclanthology\\.org/.*\\.pdf$" url)
     (cl-ppcre:regex-replace "\\.pdf$" url ""))
    ;; PMLR paper.pdf -> paper.html
    ((cl-ppcre:scan "proceedings\\.mlr\\.press/.*/.*\\.pdf$" url)
     (cl-ppcre:regex-replace "\\.pdf$" url ".html"))
    ;; ACM /doi/pdf/ -> /doi/
    ((cl-ppcre:scan "dl\\.acm\\.org/doi/pdf/" url)
     (cl-ppcre:regex-replace "/doi/pdf/" url "/doi/"))
    ;; Springer /content/pdf/ -> /article/ or /chapter/
    ((cl-ppcre:scan "link\\.springer\\.com/content/pdf/" url)
     (cl-ppcre:regex-replace "/content/pdf/(.*)\\.pdf$" url "/article/\\1"))
    (t nil)))

(defun is-pdf-url-p (url)
  "Check if a URL likely points to a PDF file."
  (or (cl-ppcre:scan "(?i)\\.pdf$" url)
      (cl-ppcre:scan "(?i)/pdf/" url)))

(defun extract-metadata-via-gpt (url)
  "Use GPT to extract title and abstract when scraping fails (e.g. for PDFs).
Returns an alist with :title and :abstract, or NIL if GPT is not available."
  (let ((api-key (get-setting :openai-api-key))
        (model (or (get-setting :gpt-model) "gpt-5.6-luna")))
    (when (or (null api-key) (string= api-key ""))
      (format t "~&[scraper] No API key — cannot use GPT for metadata extraction~%")
      (return-from extract-metadata-via-gpt nil))
    (format t "~&[scraper] Using GPT to extract metadata for: ~a~%" url)
    (let* ((prompt (format nil "I have a research paper or blog post at this URL: ~a~%~
Please provide the page's title and a detailed abstract or summary of the content. ~
If you know this paper/article, provide its actual abstract. ~
Respond in this exact format (each on its own line):~%~
TITLE: <the title>~%~
ABSTRACT: <the full abstract or content summary>"
                           url))
           (request-body
             (let ((cl-json:*json-identifier-name-to-lisp* #'identity)
                   (cl-json:*lisp-identifier-name-to-json* #'identity))
               (cl-json:encode-json-to-string
                `(("model" . ,model)
                  ("messages" . ((("role" . "user")
                                  ("content" . ,prompt))))
                  ("max_completion_tokens" . 4000))))))
      (handler-case
          (multiple-value-bind (body status)
              (dex:post "https://api.openai.com/v1/chat/completions"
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
                  (if content
                      (let ((title "")
                            (abstract ""))
                        (cl-ppcre:register-groups-bind (t-match)
                            ("(?s)TITLE:\\s*(.+?)(?:\\n|ABSTRACT:)" content)
                          (setf title (str:trim t-match)))
                        (cl-ppcre:register-groups-bind (a-match)
                            ("(?s)ABSTRACT:\\s*(.+)" content)
                          (setf abstract (str:trim a-match)))
                        (format t "~&[scraper] GPT extracted title=~s (len ~a), abstract len=~a~%"
                                (subseq title 0 (min 50 (length title)))
                                (length title)
                                (length abstract))
                        (list (cons :title title)
                              (cons :abstract abstract)))
                      (progn
                        (format t "~&[scraper] GPT returned no content in response~%")
                        nil)))
                (progn
                  (format t "~&[scraper] GPT metadata extraction returned HTTP ~a: ~a~%"
                          status (subseq body 0 (min 200 (length body))))
                  nil)))
        (error (e)
          (format t "~&[scraper] GPT metadata extraction failed: ~a~%" e)
          nil)))))

(defun scrape-paper-metadata (url)
  "Scrape metadata from a paper URL. Returns an alist with :title, :abstract, :service-name, :favicon-url."
  (let ((effective-url url)
        (service-name (or (extract-hostname url) ""))
        (favicon-url ""))
    ;; If it's a PDF URL, try to get the abstract page instead
    (when (is-pdf-url-p url)
      (let ((abs-url (pdf-url-to-abstract-url url)))
        (when abs-url
          (setf effective-url abs-url))))
    ;; Fetch and parse
    (let ((html (fetch-url-content effective-url)))
      (if html
          (let ((doc (parse-html html)))
            (if doc
                (let ((title (or (extract-title doc) ""))
                      (abstract (or (extract-abstract doc) "")))
                  (setf favicon-url (or (extract-favicon doc effective-url) ""))
                  ;; If we still have no title/abstract (e.g. PDF with no abstract page), use GPT
                  (when (and (string= title "") (string= abstract ""))
                    (let ((gpt-meta (extract-metadata-via-gpt url)))
                      (when gpt-meta
                        (setf title (or (cdr (assoc :title gpt-meta)) ""))
                        (setf abstract (or (cdr (assoc :abstract gpt-meta)) "")))))
                  ;; If title is still empty but abstract exists, try GPT for just the title
                  (when (and (string= title "") (not (string= abstract "")))
                    (let ((gpt-meta (extract-metadata-via-gpt url)))
                      (when gpt-meta
                        (setf title (or (cdr (assoc :title gpt-meta)) "")))))
                  (list (cons :title title)
                        (cons :abstract abstract)
                        (cons :service-name service-name)
                        (cons :favicon-url favicon-url)))
                ;; Parse failed — try GPT
                (let ((gpt-meta (extract-metadata-via-gpt url)))
                  (list (cons :title (or (cdr (assoc :title (or gpt-meta '()))) ""))
                        (cons :abstract (or (cdr (assoc :abstract (or gpt-meta '()))) ""))
                        (cons :service-name service-name)
                        (cons :favicon-url "")))))
          ;; Fetch failed (likely a raw PDF) — try GPT
          (let ((gpt-meta (extract-metadata-via-gpt url)))
            (list (cons :title (or (cdr (assoc :title (or gpt-meta '()))) ""))
                  (cons :abstract (or (cdr (assoc :abstract (or gpt-meta '()))) ""))
                  (cons :service-name service-name)
                  (cons :favicon-url "")))))))
