"""
SvasthaOps Framework Autologging Modules
"""
from svastha.autolog.sklearn import autolog as sklearn_autolog
from svastha.autolog.pytorch import autolog as pytorch_autolog, SvasthaPyTorchCallback

__all__ = ["sklearn_autolog", "pytorch_autolog", "SvasthaPyTorchCallback"]
