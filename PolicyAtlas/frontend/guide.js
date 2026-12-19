import { fmt, esc } from "./charts.js";
export function guide(e) {
  const evalTable =
    e?.targets
      ?.map(
        (t) =>
          "<tr><td>" +
          esc(t.name) +
          "</td><td>" +
          fmt(t.observed) +
          "%</td><td>" +
          fmt(t.simulated) +
          "%</td></tr>",
      )
      .join("") || "";
  return (
    '<div class="stack guide"><section class="card pad"><h2>Run your first experiment</h2><ol><li>Open <b>Simulation</b>. The starting dashboard shows a computed national baseline. Select a state on the map to inspect its result.</li><li>Change one policy lever. Use <b>Run settings</b> to set the population, horizon and starting seed. The baseline uses the same settings and citizen draws.</li><li>Select <b>Run simulation</b>. Watch the first replication, then the progress of all 30 matched pairs. Settings stay fixed until completion.</li><li>Save your result under a name, then open <b>Compare scenarios</b> for paired differences, uncertainty, financing and exports.</li></ol></section><section class="card pad"><h2>How the model works</h2><details open><summary>Population and facilities</summary><p>2024 DOSM state and age counts are rounded into exactly the requested number of citizens. Each state is split into ten income deciles. Household decile means are scaled to individual monthly resources. B40, M40 and T20 policy eligibility use the national household income cut-offs of RM5,860 and RM12,680. Small state pools can round to zero.</p><p>Public and private inpatient beds use 2024 counts. Outpatient slots are separate, with an assumed conversion from beds. Contracted private beds are removed from ordinary private capacity and available through the public pathway. State capacity adjustments apply to public beds and outpatient slots.</p></details><details><summary>Need, choice and first-come queues</summary><p>Each citizen has a state, age band, risk group, income and insurance status. A seeded exponential clock schedules the next need. Each episode is inpatient or outpatient. Affordability includes insurance, subsidy and state urban-access friction. Available options are ranked by payment and expected wait. An unaffordable or unavailable episode is deferred until reassessment or self-recovery.</p><p>Only inpatient episodes occupy beds. Releases precede simultaneous arrivals. Each pool admits the earliest waiting request. All runs start with empty queues.</p></details><details><summary>Outcomes and uncertainty</summary><p>Access is the percentage of episodes that start care. Waiting time is measured from queue entry to service start among treated episodes. Unmet need counts episodes still queued or deferred at the horizon. Utilisation divides occupied resource-time by available resource-time. Access Gini uses individual started-to-needed ratios, excluding citizens without a need.</p><p>QALYs integrate assumed health utilities over person-time (well 1.00, queued 0.70, deferred 0.60, in care 0.80). Resource costs and financing are separate ledgers. ICER is the mean paired cost difference divided by the mean paired QALY difference. A zero denominator has no finite result. The cost-effectiveness plane and paired bootstrap show ratio uncertainty.</p><p>Each interval uses a two-sided paired Student t calculation for differences. The dashboard reports arm means over 30 seeds. Trajectories and sparklines show the first policy replication. A missing denominator displays N/A.</p></details><details><summary>Reproducibility and storage</summary><p>Random draws use the seed, citizen, episode, process and reassessment index. The hosted app runs replications on browser workers. The local Java 21 edition uses a server-side thread pool. Saved scenarios stay in this browser. Download JSON for configuration, model version and replicate-level results, or CSV for a comparison table.</p></details></section><section class="card pad"><h2>Evidence and calibration</h2><p>Regional inputs use 2024 aggregate data. The behavioural assessment compares six private-service shares against NHMS 2023. State-level hospital activity is checked separately. Access friction, service durations, costs and utilities remain modelling assumptions. Results support classroom policy experiments. Clinical and policy prediction would require further validation.</p>' +
    (evalTable
      ? "<p><b>" +
        esc(e.withinTolerance) +
        " of " +
        esc(e.targetCount) +
        ' targets</b> fell within the proposed three-percentage-point tolerance on independent assessment seeds.</p><div class="tablewrap"><table><thead><tr><th>Private service use</th><th>NHMS 2023</th><th>Model</th></tr></thead><tbody>' +
        evalTable +
        "</tbody></table></div>"
      : "") +
    '<p><a href="https://open.dosm.gov.my/data-catalogue/population_state" target="_blank" rel="noopener">DOSM population tables</a> · <a href="https://data.gov.my/data-catalogue/hospital_beds" target="_blank" rel="noopener">MOH public hospital beds</a> · <a href="https://iku.nih.gov.my/images/nhms2023/report-nhms-2023.pdf" target="_blank" rel="noopener">NHMS 2023</a></p></section></div>'
  );
}
