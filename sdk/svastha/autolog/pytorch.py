"""
SvasthaOps Python SDK — PyTorch & PyTorch Lightning Callback Module
"""
import os
from typing import Optional, Dict, Any


class SvasthaPyTorchCallback:
    """
    PyTorch & PyTorch Lightning Callback for automated metric & epoch logging.
    
    Usage:
        import svastha
        from svastha.autolog.pytorch import SvasthaPyTorchCallback
        
        callback = SvasthaPyTorchCallback(project_id="my_project", run_name="ResNet50-Training")
        
        # In custom loop:
        callback.on_batch_end(step=step, metrics={"train_loss": loss.item()})
        callback.on_epoch_end(epoch=epoch, metrics={"val_loss": val_loss, "val_acc": val_acc})
        callback.on_train_end()
    """

    def __init__(
        self,
        project_id: Optional[str] = None,
        run_name: str = "PyTorch-Run",
        hyperparameters: Optional[Dict[str, Any]] = None,
    ):
        import svastha
        self.project_id = project_id or os.environ.get("SVASTHA_PROJECT_ID") or "default_project"
        self.run = svastha.get_active_run() or svastha.init(
            project_id=self.project_id,
            run_name=run_name,
            hyperparameters=hyperparameters or {},
            tags=["pytorch", "autolog"]
        )

    def on_batch_end(self, step: int, metrics: Dict[str, float]):
        """Log batch-level metrics (e.g. train loss, learning rate)."""
        if self.run:
            self.run.log(metrics=metrics, step=step)

    def on_epoch_end(self, epoch: int, metrics: Dict[str, float]):
        """Log epoch-level validation and aggregated metrics."""
        if self.run:
            self.run.log(metrics=metrics, epoch=epoch)

    def on_train_end(self, status: str = "completed"):
        """Finalize the active training run."""
        if self.run:
            self.run.finish(status=status)


def autolog(project_id: Optional[str] = None):
    """Enable PyTorch helper logging."""
    print("✅ SvasthaOps PyTorch callback helper ready. Use `SvasthaPyTorchCallback()` in your training loop.")
