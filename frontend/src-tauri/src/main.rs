#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::Manager;
use tauri_plugin_shell::ShellExt;
use std::sync::Mutex;

struct SidecarState {
    backend_child: Option<tauri_plugin_shell::process::CommandChild>,
    embeddings_child: Option<tauri_plugin_shell::process::CommandChild>,
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            let shell = app.shell();

            // Spawn backend sidecar (graceful if binary not found — dev mode)
            let backend_child = match shell.sidecar("research-papers-server") {
                Ok(cmd) => {
                    match cmd.spawn() {
                        Ok((mut rx, child)) => {
                            tauri::async_runtime::spawn(async move {
                                use tauri_plugin_shell::process::CommandEvent;
                                while let Some(event) = rx.recv().await {
                                    match event {
                                        CommandEvent::Stdout(line) => {
                                            println!("[backend] {}", String::from_utf8_lossy(&line));
                                        }
                                        CommandEvent::Stderr(line) => {
                                            eprintln!("[backend] {}", String::from_utf8_lossy(&line));
                                        }
                                        CommandEvent::Terminated(payload) => {
                                            println!("[backend] terminated: {:?}", payload.code);
                                            break;
                                        }
                                        _ => {}
                                    }
                                }
                            });
                            Some(child)
                        }
                        Err(e) => {
                            eprintln!("[sidecar] Failed to spawn backend: {}. Running in dev mode — start backend manually.", e);
                            None
                        }
                    }
                }
                Err(e) => {
                    eprintln!("[sidecar] Backend binary not found: {}. Running in dev mode.", e);
                    None
                }
            };

            // Spawn embeddings sidecar (graceful if binary not found — dev mode)
            let embeddings_child = match shell.sidecar("research-papers-embeddings") {
                Ok(cmd) => {
                    match cmd.spawn() {
                        Ok((mut rx, child)) => {
                            tauri::async_runtime::spawn(async move {
                                use tauri_plugin_shell::process::CommandEvent;
                                while let Some(event) = rx.recv().await {
                                    match event {
                                        CommandEvent::Stdout(line) => {
                                            println!("[embeddings] {}", String::from_utf8_lossy(&line));
                                        }
                                        CommandEvent::Stderr(line) => {
                                            eprintln!("[embeddings] {}", String::from_utf8_lossy(&line));
                                        }
                                        CommandEvent::Terminated(payload) => {
                                            println!("[embeddings] terminated: {:?}", payload.code);
                                            break;
                                        }
                                        _ => {}
                                    }
                                }
                            });
                            Some(child)
                        }
                        Err(e) => {
                            eprintln!("[sidecar] Failed to spawn embeddings: {}. Semantic search unavailable.", e);
                            None
                        }
                    }
                }
                Err(e) => {
                    eprintln!("[sidecar] Embeddings binary not found: {}. Semantic search unavailable.", e);
                    None
                }
            };

            app.manage(Mutex::new(SidecarState {
                backend_child,
                embeddings_child,
            }));

            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                let state_handle = window.state::<Mutex<SidecarState>>();
                let mut guard = match state_handle.lock() {
                    Ok(g) => g,
                    Err(_) => return,
                };
                if let Some(child) = guard.backend_child.take() {
                    let _ = child.kill();
                }
                if let Some(child) = guard.embeddings_child.take() {
                    let _ = child.kill();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
