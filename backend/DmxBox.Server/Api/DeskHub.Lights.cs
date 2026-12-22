using Microsoft.AspNetCore.SignalR;

namespace DmxBox.Server.Api;

// The hub's part for the lists of lights of the fixture libraries that Lunet carries (FixtureLibrary): how
// they stand, and Look for newer lists. The lists themselves come over HTTP (GET /api/library), being big.
internal partial class DeskHub
{
    /// <summary>How the lists of lights stand: when they were listed, how many lights of each library, and whether they are newer ones an update brought.</summary>
    public LightsInfo GetLightsInfo()
    {
        return _lights.Info;
    }

    /// <summary>
    /// Back to the lists of lights Lunet carries: the newer lists an update kept go (a key on the Patch view while they
    /// are in use). Only from the PC. Every page hears of it (LightsChanged).
    /// </summary>
    /// <returns>How the lists stand then.</returns>
    public async Task<LightsInfo> UseBuiltInLights()
    {
        if (!IsLocal)
            throw new HubException("The lists of lights are chosen on the PC the desk program runs on.");

        if (_lights.UseBuiltIn())
            await Clients.All.LightsChanged(_lights.Info);
        return _lights.Info;
    }

    /// <summary>
    /// Look for newer lists: the libraries' repositories on GitHub are read again, only the files that changed,
    /// and newer lists are kept and used from then on. It takes from a few seconds to a few minutes, so it
    /// answers as a stream: how far it is, and at the end how the lists stand with a sentence for the page.
    /// Only from the PC: it fetches from the internet there. Every page hears of newer lists (LightsChanged).
    /// </summary>
    public async IAsyncEnumerable<LightsStep> UpdateLights([System.Runtime.CompilerServices.EnumeratorCancellation] CancellationToken cancel)
    {
        if (!IsLocal)
            throw new HubException("The lists of lights are updated on the PC the desk program runs on.");

        IAsyncEnumerator<LightsStep> steps = _lights.UpdateAsync(_lightsUpdate, cancel).GetAsyncEnumerator(cancel);
        try
        {
            while (true)
            {
                LightsStep step;
                try
                {
                    if (!await steps.MoveNextAsync())
                        break;
                    step = steps.Current;
                }
                catch (DeskException e)
                {
                    // UserErrorFilter sees only the start of a stream: the refusal is said here as it says them.
                    throw new HubException(e.Message);
                }

                if (step.Info is not null)
                    await Clients.All.LightsChanged(step.Info);
                yield return step;
            }
        }
        finally
        {
            await steps.DisposeAsync();
        }
    }
}
