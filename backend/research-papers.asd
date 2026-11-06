(defsystem "research-papers"
  :version "1.1.0"
  :author "Research Papers App"
  :description "REST API backend for research papers manager"
  :depends-on ("hunchentoot"
               "cl-json"
               "dexador"
               "plump"
               "sqlite"
               "cl-ppcre"
               "local-time"
               "alexandria"
               "str")
  :serial t
  :components ((:module "src"
                :serial t
                :components ((:file "package")
                             (:file "config")
                             (:file "database")
                             (:file "scraper")
                             (:file "gpt")
                             (:file "macros")
                             (:file "api")
                             (:file "main")))))
