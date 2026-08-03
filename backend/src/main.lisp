(in-package #:research-papers)

(defun start-server (&key (port *api-port*))
  "Start the Hunchentoot server on the given port."
  (when *server*
    (format t "~&Server already running. Stopping first...~%")
    (stop-server))
  ;; Connect to database
  (connect-db)
  (format t "~&Database connected at ~a~%" (namestring *db-path*))
  ;; Start the HTTP server
  (setf *server*
        (make-instance 'api-acceptor
                       :port port
                       :address "0.0.0.0"))
  (hunchentoot:start *server*)
  (format t "~&Server started on port ~a~%" port)
  *server*)

(defun stop-server ()
  "Stop the Hunchentoot server and disconnect the database."
  (when *server*
    (hunchentoot:stop *server*)
    (setf *server* nil)
    (format t "~&Server stopped.~%"))
  (disconnect-db)
  (format t "~&Database disconnected.~%"))

(defun main ()
  "Entry point for the application."
  (start-server)
  ;; Keep the process alive
  (format t "~&Press Ctrl+C to stop the server.~%")
  (handler-case
      (loop (sleep 1))
    (#+sbcl sb-sys:interactive-interrupt
     #+ccl ccl:interrupt-signal-condition
     #+ecl ext:interactive-interrupt
     #-(or sbcl ccl ecl) condition
     ()
      (format t "~&~%Shutting down...~%")
      (stop-server))))
