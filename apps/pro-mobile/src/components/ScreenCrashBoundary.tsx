import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

type ScreenCrashBoundaryProps = {
  resetKey: string;
  children: React.ReactNode;
};

type ScreenCrashBoundaryState = {
  resetKey: string;
  failed: boolean;
  message: string;
};

/**
 * A render error on Android release finishes the activity. Keep the process
 * alive and let the agent try the screen again.
 */
export class ScreenCrashBoundary extends React.Component<
  ScreenCrashBoundaryProps,
  ScreenCrashBoundaryState
> {
  state: ScreenCrashBoundaryState = {
    resetKey: this.props.resetKey,
    failed: false,
    message: "",
  };

  static getDerivedStateFromError(
    error: unknown,
  ): Pick<ScreenCrashBoundaryState, "failed" | "message"> {
    const message =
      error instanceof Error && error.message.trim()
        ? error.message.trim()
        : "This screen ran into a problem.";
    return { failed: true, message };
  }

  static getDerivedStateFromProps(
    props: ScreenCrashBoundaryProps,
    state: ScreenCrashBoundaryState,
  ): Partial<ScreenCrashBoundaryState> | null {
    if (props.resetKey === state.resetKey) return null;
    return { resetKey: props.resetKey, failed: false, message: "" };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={styles.wrap}>
        <Text style={styles.title}>This screen ran into a problem.</Text>
        {this.state.message ? (
          <Text style={styles.detail}>{this.state.message}</Text>
        ) : null}
        <TouchableOpacity
          style={styles.button}
          onPress={() => this.setState({ failed: false })}
          activeOpacity={0.85}
        >
          <Text style={styles.buttonText}>Try again</Text>
        </TouchableOpacity>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: "#F5F7FA",
    gap: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1E2A38",
    textAlign: "center",
  },
  detail: {
    fontSize: 13,
    color: "#64748B",
    textAlign: "center",
  },
  button: {
    backgroundColor: "#0F766E",
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
});
