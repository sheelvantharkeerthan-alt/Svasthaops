# Model Architecture definition
import torch
import torch.nn as nn

class MLModel(nn.Module):
    def __init__(self, input_dim=64, hidden_dim=128, num_classes=10):
        super(MLModel, self).__init__()
        self.net = nn.Sequential(
            nn.Linear(input_dim, hidden_dim),
            nn.BatchNorm1d(hidden_dim),
            nn.ReLU(),
            nn.Dropout(0.2),
            nn.Linear(hidden_dim, num_classes)
        )

    def forward(self, x):
        return self.net(x)
