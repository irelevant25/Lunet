namespace DmxBox.Server.Outputs;

/// <summary>
/// What the lights do as the desk program ends as it should (Exit, Windows shutting down, Ctrl+C, an update), as the
/// start options say (<see cref="StartOptions.ExitFade"/>): they hold the last look, or the light goes out over a few
/// seconds before the outputs end. A crash ends nothing here: the outputs then hold what they can.
/// </summary>
/// <remarks>
/// The host stops its services in the reverse order of their adding, one after the other, and this one is added after
/// all the others: it is stopped first, while the desk's clock and every output still run and send the light on its way
/// out.
/// </remarks>
internal sealed class ExitFade : IHostedService
{
    // A little longer than the fade, so that every output has sent the dark frame, and its repeats, before it ends.
    private static readonly TimeSpan Settle = TimeSpan.FromMilliseconds(300);

    private readonly Desk _desk;
    private readonly StartOptionsStore _options;
    private readonly ILogger<ExitFade> _log;

    /// <summary>Puts the fade together; the host runs it.</summary>
    /// <param name="desk">The desk whose light goes out.</param>
    /// <param name="options">The start options, which say how long the light takes, or that it holds.</param>
    /// <param name="log">Gets a line when the light goes out.</param>
    public ExitFade(Desk desk, StartOptionsStore options, ILogger<ExitFade> log)
    {
        _desk = desk;
        _options = options;
        _log = log;
    }

    /// <inheritdoc/>
    public Task StartAsync(CancellationToken cancellationToken)
    {
        return Task.CompletedTask;
    }

    /// <summary>
    /// The desk program ends: with a fade in the start options, the light goes out over that time, and this returns when
    /// it is dark; holding, or with the output held after a crash, at once.
    /// </summary>
    /// <param name="cancellationToken">The host waits no longer: the outputs end as they are.</param>
    public async Task StopAsync(CancellationToken cancellationToken)
    {
        double seconds = _options.Current.ExitFade;
        if (seconds <= 0 || _desk.OutputHeld)
            return;

        _log.LogInformation("Lunet ends: the light goes out in {Seconds} s.", seconds);
        _desk.FadeOutForExit(seconds);
        try
        {
            await Task.Delay(TimeSpan.FromSeconds(seconds) + Settle, cancellationToken);
        }
        catch (OperationCanceledException)
        {
            // The host waits no longer.
        }
    }
}
