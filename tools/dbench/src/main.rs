use anyhow::{Context, Result};
use clap::Parser;

use dbench::cli::{Cli, Cmd, UnitKind};
use dbench::client::{self, Ctx};
use dbench::job::JobSpec;

#[tokio::main]
async fn main() -> Result<()> {
    let cli = Cli::parse();
    match cli.cmd {
        Cmd::Serve(args) => dbench::server::serve(args.resolve()?).await,
        Cmd::ServiceUnit { kind, serve } => {
            let cfg = serve.resolve()?;
            let exe = std::env::current_exe()?.canonicalize()?;
            let argv = cfg.to_serve_argv();
            let path = cfg.child_path().to_string_lossy().into_owned();
            let text = match kind {
                UnitKind::Systemd => dbench::service_unit::systemd(&exe, &argv, &path),
                UnitKind::Launchd => {
                    dbench::service_unit::launchd(&exe, &argv, &path, &cfg.home.join("dbench.log"))
                }
            };
            print!("{text}");
            Ok(())
        }
        Cmd::Nodes => client::cmd_nodes(&Ctx::load(cli.config, cli.json)?).await,
        Cmd::Submit {
            node,
            id,
            install_id,
            combination,
            pack,
            scope,
            stories,
            from_run,
            from_story,
            run_id,
            client: c,
            no_record,
            server_env,
            repeat,
            repeat_from,
        } => {
            let ctx = Ctx::load(cli.config, cli.json)?;
            let jobs = dbench::ids::expand_repeats(&id, &run_id, repeat, repeat_from)
                .map_err(anyhow::Error::msg)?;
            // A partial rerun's code and record come from the lake here, once for every repeat (story 23), and so
            // does every job's list of the runs marked invalid there (none sent when this host has no lake).
            let mut inputs = None;
            let invalid_runs = match ctx.lake_state_if_any() {
                Some(state) => Some(
                    dbench::job_inputs::invalid_from_lake(&state)
                        .map_err(anyhow::Error::msg)
                        .context("the runs marked invalid in the lake")?,
                ),
                None => None,
            };
            for (job_id, job_run_id) in jobs {
                let spec = JobSpec {
                    install_id: install_id.clone().unwrap_or_default(),
                    combination: combination.clone(),
                    pack: pack.trim_end_matches('/').to_string(),
                    scope: scope.clone(),
                    stories: stories.clone(),
                    run_id: job_run_id,
                    client: c.into(),
                    record: !no_record,
                    server_env: server_env.iter().cloned().collect(),
                    from_run: from_run.as_deref().map(|r| r.trim_end_matches('/').to_string()),
                    from_story,
                };
                spec.validate()
                    .map_err(anyhow::Error::msg)
                    .context("job spec")?;
                if let (Some(r), None) = (spec.from_run.as_deref(), &inputs) {
                    let first = dbench::job_inputs::first_story(&spec).context("a partial rerun names its stories")?;
                    inputs = Some(dbench::job_inputs::from_lake(&ctx.lake_state()?, r, first).map_err(anyhow::Error::msg)?);
                }
                client::cmd_submit(&ctx, &node, &job_id, spec, inputs.as_ref(), invalid_runs.as_deref()).await?;
            }
            Ok(())
        }
        Cmd::Status { node, id } => {
            client::cmd_status(
                &Ctx::load(cli.config, cli.json)?,
                node.as_deref(),
                id.as_deref(),
            )
            .await
        }
        Cmd::Logs {
            node,
            id,
            follow,
            from,
        } => client::cmd_logs(&Ctx::load(cli.config, cli.json)?, &node, &id, follow, from).await,
        Cmd::Events { node, id } => {
            client::cmd_events(&Ctx::load(cli.config, cli.json)?, &node, &id).await
        }
        Cmd::Hold { node, reason } => {
            client::cmd_hold(&Ctx::load(cli.config, cli.json)?, &node, &reason).await
        }
        Cmd::HarnessRelease(args) => dbench::release::run(&args),
        Cmd::Ingest(args) => dbench::ingest::cmd_ingest(&args, cli.json),
        Cmd::Label(args) => dbench::label::cmd_label(&args).await,
        Cmd::Analyse(args) => dbench::analytics::cmd_analyse(&args, cli.json),
        Cmd::Stalls(args) => dbench::stalls::cmd_stalls(&args, cli.json),
        Cmd::CodeImport(args) => {
            let state = lake_state(args.state, cli.config, cli.json)?;
            dbench::lake_code::cmd_code_import(&state, cli.json)
        }
        Cmd::CodeStoryRefs(args) => {
            let state = lake_state(args.state, cli.config, cli.json)?;
            dbench::lake_code::cmd_code_story_refs(&state, args.apply, cli.json)
        }
        Cmd::Collect(args) => dbench::collector::cmd_collect(&Ctx::load(cli.config, cli.json)?, &args).await,
        Cmd::Release { node } => client::cmd_release(&Ctx::load(cli.config, cli.json)?, &node).await,
        Cmd::Move { node, id, before } => {
            client::cmd_move(&Ctx::load(cli.config, cli.json)?, &node, &id, before.as_deref()).await
        }
        Cmd::Cancel { node, id, reason } => {
            client::cmd_cancel(&Ctx::load(cli.config, cli.json)?, &node, &id, &reason).await
        }
        Cmd::SkipStory {
            node,
            id,
            story,
            reason,
        } => {
            client::cmd_skip_story(
                &Ctx::load(cli.config, cli.json)?,
                &node,
                &id,
                story,
                &reason,
            )
            .await
        }
    }
}

/// The lake's state folder: the one given, else the parent of `[collect] store` in nodes.toml.
fn lake_state(given: Option<std::path::PathBuf>, config: Option<std::path::PathBuf>, json: bool) -> Result<std::path::PathBuf> {
    if let Some(state) = given {
        return Ok(state);
    }
    let ctx = Ctx::load(config, json)?;
    let store = ctx.collect.store.clone().context("--state, or [collect] store in nodes.toml")?;
    Ok(store.parent().context("[collect] store has no parent folder")?.to_path_buf())
}
